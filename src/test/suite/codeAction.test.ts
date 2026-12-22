import * as assert from "assert";
import * as vscode from "vscode";
import { ensureExtensionActivated } from "./testUtils.js";
import { getWorkspaceFolderUri } from "./formatTestUtils.js";

/**
 * Helper to wait for a specified number of milliseconds
 */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Check if a formatter is registered that would change the document
 */
async function hasFormattingEdits(uri: vscode.Uri) {
  const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
    "vscode.executeFormatDocumentProvider",
    uri,
    {},
  );
  return Boolean(edits?.length);
}

/**
 * Type `text` into a new file in the given workspace folder and save it, so that
 * the codeActionsOnSave settings of that folder apply.
 * @returns the text of the document after saving
 */
async function typeAndSave(workspaceFolderName: string, text: string) {
  const base = getWorkspaceFolderUri(workspaceFolderName);
  const uri = vscode.Uri.joinPath(base, "save.js");
  await vscode.workspace.fs.writeFile(uri, new Uint8Array());
  try {
    const doc = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(doc);

    // Retry until something changed the text on save, because VS Code may not
    // run code actions and formatters yet when the first test starts
    for (let attempt = 0; attempt < 10; attempt++) {
      await editor.edit((edit) =>
        edit.replace(new vscode.Range(0, 0, doc.lineCount, 0), text),
      );
      if (await hasFormattingEdits(uri)) {
        await doc.save();
        if (doc.getText() !== text) {
          break;
        }
      }
      await delay(500);
    }
    return doc.getText();
  } finally {
    await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
    await vscode.workspace.fs.delete(uri);
  }
}

describe("Test Prettier Code Actions", () => {
  const unformattedCode = `const  x   =  {  a: 1, b: 2  }`;

  before(async () => {
    await ensureExtensionActivated();
  });

  it("provides source.fixAll.prettier code action", async () => {
    const doc = await vscode.workspace.openTextDocument({
      content: unformattedCode,
      language: "javascript",
    });
    await vscode.window.showTextDocument(doc);

    // Get code actions for the document
    const codeActions = await vscode.commands.executeCommand<
      vscode.CodeAction[]
    >(
      "vscode.executeCodeActionProvider",
      doc.uri,
      new vscode.Range(0, 0, doc.lineCount, 0),
    );

    // Find the Prettier code action
    const prettierAction = codeActions?.find(
      (action) => action.kind?.value === "source.fixAll.prettier",
    );

    assert.ok(prettierAction, "Prettier code action should be available");
    assert.equal(
      prettierAction?.title,
      "Format with Prettier",
      "Code action should have correct title",
    );
  });

  it("formats document using code action", async () => {
    const doc = await vscode.workspace.openTextDocument({
      content: unformattedCode,
      language: "javascript",
    });
    await vscode.window.showTextDocument(doc);

    // Get code actions for the document
    const codeActions = await vscode.commands.executeCommand<
      vscode.CodeAction[]
    >(
      "vscode.executeCodeActionProvider",
      doc.uri,
      new vscode.Range(0, 0, doc.lineCount, 0),
    );

    // Find and apply the Prettier code action
    const prettierAction = codeActions?.find(
      (action) => action.kind?.value === "source.fixAll.prettier",
    );

    assert.ok(prettierAction, "Prettier code action should be available");

    // Apply the code action
    if (prettierAction?.edit) {
      await vscode.workspace.applyEdit(prettierAction.edit);
    }

    const formattedText = doc.getText();

    // Verify the document was formatted correctly
    // Normalize line endings for cross-platform compatibility
    const normalizedFormatted = formattedText.replace(/\r\n/g, "\n");
    const expectedNormalized = `const x = { a: 1, b: 2 };\n`;

    assert.equal(
      normalizedFormatted,
      expectedNormalized,
      "Document should be formatted correctly after applying code action",
    );
  });

  it("does NOT provide code action when defaultFormatter is not prettier", async function () {
    // Increase timeout for this test as it involves workspace folder switching
    this.timeout(10000);

    // The 'workspace' folder has editor.defaultFormatter set to
    // vscode.typescript-language-features for JavaScript files
    const base = getWorkspaceFolderUri("workspace");
    const testFilePath = vscode.Uri.joinPath(base, "test.js");
    const doc = await vscode.workspace.openTextDocument(testFilePath);
    await vscode.window.showTextDocument(doc);

    // Wait for formatter registration to complete
    await delay(1000);

    // Get code actions for the document
    const codeActions = await vscode.commands.executeCommand<
      vscode.CodeAction[]
    >(
      "vscode.executeCodeActionProvider",
      doc.uri,
      new vscode.Range(0, 0, doc.lineCount, 0),
    );

    // Prettier code action should NOT be available
    const prettierAction = codeActions?.find(
      (action) => action.kind?.value === "source.fixAll.prettier",
    );

    assert.ok(
      !prettierAction,
      "Prettier code action should NOT be available when defaultFormatter is not prettier",
    );
  });

  it("provides code action when source.fixAll.prettier is explicitly enabled", async function () {
    // Increase timeout for this test as it involves workspace folder switching
    this.timeout(10000);

    // The 'workspace-explicit-prettier' folder has:
    // - editor.defaultFormatter set to a different formatter
    // - BUT source.fixAll.prettier is explicitly set to "always"
    const base = getWorkspaceFolderUri("workspace-explicit-prettier");
    const testFilePath = vscode.Uri.joinPath(base, "test.js");
    const doc = await vscode.workspace.openTextDocument(testFilePath);
    await vscode.window.showTextDocument(doc);

    // Wait for formatter registration to complete
    await delay(1000);

    // Get code actions for the document
    const codeActions = await vscode.commands.executeCommand<
      vscode.CodeAction[]
    >(
      "vscode.executeCodeActionProvider",
      doc.uri,
      new vscode.Range(0, 0, doc.lineCount, 0),
    );

    // Prettier code action SHOULD be available because explicitly enabled
    const prettierAction = codeActions?.find(
      (action) => action.kind?.value === "source.fixAll.prettier",
    );

    assert.ok(
      prettierAction,
      "Prettier code action should be available when source.fixAll.prettier is explicitly enabled",
    );
  });

  it("does not conflict with other source.fixAll actions on save", async function () {
    this.timeout(20000);

    // Like ESLint's no-multiple-empty-lines, remove the second empty line
    const fixAll = vscode.languages.registerCodeActionsProvider(
      { language: "javascript" },
      {
        provideCodeActions(document) {
          if (!document.getText().includes("\n\n\n")) {
            return [];
          }
          const action = new vscode.CodeAction(
            "Fix all",
            vscode.CodeActionKind.SourceFixAll.append("test"),
          );
          action.edit = new vscode.WorkspaceEdit();
          action.edit.delete(document.uri, new vscode.Range(1, 0, 2, 0));
          return [action];
        },
      },
      {
        providedCodeActionKinds: [
          vscode.CodeActionKind.SourceFixAll.append("test"),
        ],
      },
    );

    try {
      // The 'workspace-fix-all' folder enables source.fixAll and formatOnSave
      const actual = await typeAndSave(
        "workspace-fix-all",
        "const a = 1;\n\n\nconst b = 2;\nconst  c  =  3;\n",
      );
      assert.equal(actual, "const a = 1;\n\nconst b = 2;\nconst c = 3;\n");
    } finally {
      fixAll.dispose();
    }
  });

  it("formats on save when source.fixAll.prettier is enabled", async function () {
    this.timeout(20000);

    // The 'workspace-explicit-prettier' folder does not enable formatOnSave
    const actual = await typeAndSave(
      "workspace-explicit-prettier",
      unformattedCode,
    );
    assert.equal(actual, "const x = { a: 1, b: 2 };\n");
  });

  it("provides code action when source.fixAll is requested manually", async () => {
    const doc = await vscode.workspace.openTextDocument({
      content: unformattedCode,
      language: "javascript",
    });
    await vscode.window.showTextDocument(doc);

    const codeActions = await vscode.commands.executeCommand<
      vscode.CodeAction[]
    >(
      "vscode.executeCodeActionProvider",
      doc.uri,
      new vscode.Range(0, 0, doc.lineCount, 0),
      vscode.CodeActionKind.SourceFixAll.value,
    );

    assert.ok(
      codeActions?.some(
        (action) => action.kind?.value === "source.fixAll.prettier",
      ),
      "Prettier code action should be available when source.fixAll is requested manually",
    );
  });
});
