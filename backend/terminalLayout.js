const fs = require('fs');

function stripAnsi(value) {
  return String(value || '').replace(/\u001b\[[0-9;]*m/g, '');
}

function padEnd(value, width) {
  const text = stripAnsi(value);
  if (text.length >= width) return text.slice(0, width);
  return text + ' '.repeat(width - text.length);
}

class TerminalSplitLayout {
  constructor() {
    this.bannerLines = [];
    this.activityLines = [];
    this.maxActivityLines = 60;
  }

  setBanner(lines) {
    this.bannerLines = Array.isArray(lines) ? lines : [];
    this.render();
  }

  pushActivity(line) {
    this.activityLines.push(String(line));
    if (this.activityLines.length > this.maxActivityLines) {
      this.activityLines.shift();
    }
    this.render();
  }

  render() {
    if (!process.stdout || !process.stdout.isTTY) return;

    const width = process.stdout.columns || 140;
    const height = process.stdout.rows || 40;
    const leftWidth = Math.max(40, Math.floor(width * 0.42));
    const rightWidth = Math.max(40, width - leftWidth - 3);

    const leftLines = this.bannerLines.length ? this.bannerLines : [''];
    const rightLines = this.activityLines.slice(-Math.max(1, height - 2));

    const output = [];
    for (let i = 0; i < height; i++) {
      const left = leftLines[i] || '';
      const right = rightLines[i] || '';
      output.push(`${padEnd(left, leftWidth)}  ${padEnd(right, rightWidth)}`);
    }

    process.stdout.write('\x1b[?25l\x1b[2J\x1b[H');
    process.stdout.write(output.join('\n') + '\n');
    process.stdout.write('\x1b[?25h');
  }
}

module.exports = new TerminalSplitLayout();
