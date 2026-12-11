import * as assert from "assert";
import * as vscode from "vscode";
import { ensureExtensionActivated } from "./testUtils.js";

describe("Test format Document Ranges", () => {
  before(async () => {
    await ensureExtensionActivated();
  });

  it("it formats JavaScript ranges", async () => {
    const input = `\
  let i    ="format me!"
  let  j  = "leave me alone"
  let     k  = 'format me too!'`;
    const expected = `\
  let i = "format me!";
  let  j  = "leave me alone"
  let k = "format me too!";`;

    const doc = await vscode.workspace.openTextDocument({
      content: input,
      language: "javascript",
    });

    const editor = await vscode.window.showTextDocument(doc);
    editor.selections = [
      new vscode.Selection(0, 1, 0, 6),
      new vscode.Selection(2, 1, 2, 7),
    ];

    await vscode.commands.executeCommand("editor.action.formatSelection");
    const output = doc.getText();

    assert.equal(output, expected);
  });

  it("formats a selection starting at the beginning of the document", async () => {
    const doc = await vscode.workspace.openTextDocument({
      content: "const  first=1;\nconst  second=2;\n",
      language: "javascript",
    });

    const editor = await vscode.window.showTextDocument(doc);
    editor.selection = new vscode.Selection(
      new vscode.Position(0, 0),
      doc.lineAt(0).range.end,
    );

    await vscode.commands.executeCommand("editor.action.formatSelection");

    assert.strictEqual(doc.getText(), "const first = 1;\nconst  second=2;\n");
  });
});
