import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const file = resolve('src/site/components/VinhQuangChatbot.astro');
const source = await readFile(file, 'utf8');
const newline = source.includes('\r\n') ? '\r\n' : '\n';
const anchor = '    question.addEventListener("input", update);';
const marker = '// VQ: Enter sends; Shift+Enter inserts a newline.';
const handler = [
  '    ' + marker,
  '    question.addEventListener("keydown", (event) => {',
  '      if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;',
  '      // Do not submit while an IME is composing text (Vietnamese, Japanese, etc.).',
  '      if (event.isComposing || event.keyCode === 229) return;',
  '      event.preventDefault();',
  '      if (event.repeat) return;',
  '      update();',
  '      if (send.disabled) return;',
  '      form.requestSubmit(send);',
  '    });',
].join(newline);

if (source.includes(marker)) {
  if (!source.includes(handler)) throw new Error('Existing Enter handler differs; inspect the component before editing.');
  console.log('Enter-to-send already installed. No changes.');
} else {
  const expected = anchor + newline + '    form.addEventListener("submit", async (event) => {';
  if (source.split(expected).length !== 2 || !source.includes('const send = root.querySelector("[data-vq-send]") as HTMLButtonElement;')) {
    throw new Error('Unexpected chatbot source; no file was changed.');
  }
  if (/question\.addEventListener\(["']keydown["']/.test(source)) throw new Error('Existing textarea keyboard handler; no file was changed.');
  const patched = source.replace(expected, anchor + newline + handler + newline + '    form.addEventListener("submit", async (event) => {');
  await writeFile(file, patched, 'utf8');
  console.log('Updated src/site/components/VinhQuangChatbot.astro');
}
