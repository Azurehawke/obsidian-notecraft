import { Notice, Plugin } from "obsidian";

export default class NoteCraftPlugin extends Plugin {
  async onload() {
    this.addCommand({
      id: "open-notecraft",
      name: "Open a NoteCraft notebook",
      callback: () => {
        new Notice("NoteCraft: notebooks are not wired up yet.");
      },
    });
  }

  onunload() {}
}
