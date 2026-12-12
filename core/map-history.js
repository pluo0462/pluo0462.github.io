class MapHistory {
  constructor() {
    this.undoStack = [];
    this.redoStack = [];
    this.sequence = 0;
  }

  peek(action) {
    return (action === "undo" ? this.undoStack : this.redoStack).at(-1);
  }

  commit(record, action) {
    if (action === "undo") this.redoStack.push(this.undoStack.pop());
    else if (action === "redo") this.undoStack.push(this.redoStack.pop());
    else {
      this.undoStack.push(record);
      if (this.undoStack.length > 50) this.undoStack.shift();
      this.redoStack.length = 0;
    }
  }
}
