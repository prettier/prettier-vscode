import * as vscode from "vscode";

// Simple assert function for browser
function ok(value: unknown, message?: string): void {
  if (!value) {
    throw new Error(message || "Assertion failed");
  }
}

suite("Web Extension Smoke Tests", function () {
  this.timeout(10000);

  test("Extension should be present", () => {
    const extension = vscode.extensions.getExtension("esbenp.prettier-vscode");
    ok(extension, "Extension should be installed");
  });

  test("Extension should activate", async () => {
    const extension = vscode.extensions.getExtension("esbenp.prettier-vscode");
    ok(extension, "Extension should be installed");

    // Activate the extension if not already active
    if (!extension!.isActive) {
      await extension!.activate();
    }
    ok(extension!.isActive, "Extension should be active");
  });

  test("Format command should be registered", async () => {
    const commands = await vscode.commands.getCommands(true);
    ok(
      commands.includes("prettier.forceFormatDocument"),
      "prettier.forceFormatDocument command should be registered",
    );
  });

  test("Should format JavaScript content", async () => {
    // Create an untitled document with ugly JavaScript
    const doc = await vscode.workspace.openTextDocument({
      language: "javascript",
      content: "const   x    =    1   ;   console.log(  x  )  ;",
    });

    const editor = await vscode.window.showTextDocument(doc);

    // Format the document
    const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
      "vscode.executeFormatDocumentProvider",
      doc.uri,
      { tabSize: 2, insertSpaces: true },
    );

    if (edits && edits.length > 0) {
      const workspaceEdit = new vscode.WorkspaceEdit();
      workspaceEdit.set(doc.uri, edits);
      await vscode.workspace.applyEdit(workspaceEdit);
    }

    // The bundled Prettier should format the code
    const formattedText = editor.document.getText();
    ok(
      !formattedText.includes("    "), // Should not have extra spaces
      "Document should be formatted",
    );
  });

  // A single replacement spanning more than 100,000 characters bypasses
  // VS Code's finer-grained diff and moves markers to the end of the edit.
  const middle = "const text = `" + "unchanged line\n".repeat(7000) + "`;\n";

  for (const eol of ["\n", "\r\n"]) {
    test(`Formatting preserves the cursor between distant changes (${eol === "\n" ? "LF" : "CRLF"})`, async () => {
      const doc = await vscode.workspace.openTextDocument({
        language: "javascript",
        content: ("const a=1;\n" + middle + "const b=2;\n").replaceAll(
          "\n",
          eol,
        ),
      });
      const editor = await vscode.window.showTextDocument(doc);
      const cursor = new vscode.Position(3500, 4);
      editor.selection = new vscode.Selection(cursor, cursor);

      const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
        "vscode.executeFormatDocumentProvider",
        doc.uri,
        { tabSize: 2, insertSpaces: true },
      );
      const changes = new vscode.WorkspaceEdit();
      changes.set(doc.uri, edits);
      await vscode.workspace.applyEdit(changes);

      ok(
        doc.getText() ===
          ("const a = 1;\n" + middle + "const b = 2;\n").replaceAll("\n", eol),
        "Incorrect formatting",
      );
      ok(
        editor.selection.active.isEqual(cursor),
        "Formatting moved the cursor",
      );
    });
  }

  test("Forced formatting applies all edits even when lines are inserted", async () => {
    const doc = await vscode.workspace.openTextDocument({
      language: "javascript",
      content: "const a=1;const b=2;\n" + middle + "const c=3;\n",
    });
    const editor = await vscode.window.showTextDocument(doc);
    const cursor = new vscode.Position(3500, 4);
    editor.selection = new vscode.Selection(cursor, cursor);

    await vscode.commands.executeCommand("prettier.forceFormatDocument");

    ok(
      doc.getText() ===
        "const a = 1;\nconst b = 2;\n" + middle + "const c = 3;\n",
      "Missing edits",
    );
    ok(
      editor.selection.active.isEqual(cursor.translate(1)),
      "Cursor lost its line",
    );
  });
});
