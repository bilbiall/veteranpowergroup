"use client";
import { useEffect, useRef } from "react";
const fontChoices = ["Arial", "Aptos", "Calibri", "Cambria", "Courier New", "Georgia", "Tahoma", "Times New Roman", "Verdana"];
const allowedTags = new Set(["P", "DIV", "BR", "IMG", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "SPAN", "FONT", "OL", "UL", "LI", "H1", "H2", "H3", "BLOCKQUOTE"]);

function safeFontFamily(value: string) {
  const clean = value.replace(/["']/g, "").trim();
  return clean.length <= 120 && /^[\w\s,()-]+$/.test(clean) && !/url|expression|var\(/i.test(clean) ? clean : "";
}

function safeColor(value: string) {
  const clean = value.trim();
  return /^#[\da-f]{3,8}$/i.test(clean) || /^rgba?\([\d\s.,%]+\)$/i.test(clean) || /^[a-z]{3,20}$/i.test(clean) ? clean : "";
}

function cleanHtmlNode(node: Node, target: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) return target.createTextNode(node.textContent ?? "");
  if (!(node instanceof Element)) return null;
  if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "MATH"].includes(node.tagName)) return null;
  if (!allowedTags.has(node.tagName)) {
    const fragment = target.createDocumentFragment();
    for (const child of Array.from(node.childNodes)) {
      const clean = cleanHtmlNode(child, target);
      if (clean) fragment.append(clean);
    }
    return fragment;
  }

  const htmlElement = node as HTMLElement;
  const clean = target.createElement(node.tagName.toLowerCase());
  if (node.tagName === "IMG") {
    const image = node as HTMLImageElement;
    if (!/^data:image\/(?:png|jpe?g|gif);base64,[\da-z+/=\s]+$/i.test(image.src) || image.src.length > 3_000_000) return null;
    clean.setAttribute("src", image.src.replace(/\s/g, ""));
    clean.setAttribute("alt", image.alt.slice(0, 200));
    clean.setAttribute("width", String(Math.min(600, Math.max(40, image.width || 600))));
    clean.setAttribute("height", String(Math.min(900, Math.max(40, image.height || 300))));
    return clean;
  }
  const fontFace = node.getAttribute("face");
  const fontFamily = safeFontFamily(htmlElement.style.fontFamily || fontFace || "");
  const fontSize = htmlElement.style.fontSize.trim();
  const color = safeColor(htmlElement.style.color || node.getAttribute("color") || "");
  const align = htmlElement.style.textAlign;
  const weight = htmlElement.style.fontWeight;
  const fontStyle = htmlElement.style.fontStyle;
  const decoration = htmlElement.style.textDecorationLine || htmlElement.style.textDecoration;
  const indent = htmlElement.style.marginLeft || htmlElement.style.paddingLeft;
  const styles: string[] = [];
  if (fontFamily) styles.push(`font-family:${fontFamily}`);
  if (/^(\d+(\.\d+)?(pt|px|em|rem|%))$/i.test(fontSize)) styles.push(`font-size:${fontSize}`);
  if (color) styles.push(`color:${color}`);
  if (["left", "center", "right", "justify"].includes(align)) styles.push(`text-align:${align}`);
  if (weight.toLowerCase() === "bold" || Number(weight) >= 600) styles.push("font-weight:bold");
  if (/italic|oblique/i.test(fontStyle)) styles.push("font-style:italic");
  if (/underline/i.test(decoration)) styles.push("text-decoration:underline");
  if (/^\d+(?:\.\d+)?(?:px|pt|em|rem)$/i.test(indent)) styles.push(`margin-left:${indent}`);
  if (styles.length) clean.setAttribute("style", styles.join(";"));
  for (const child of Array.from(node.childNodes)) {
    const sanitized = cleanHtmlNode(child, target);
    if (sanitized) clean.append(sanitized);
  }
  return clean;
}

function sanitizeHtml(html: string) {
  const source = new DOMParser().parseFromString(html, "text/html");
  for (const block of Array.from(source.body.querySelectorAll("p, div, li")).reverse()) {
    const text = (block.textContent ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\ufeff]/gu, "").trim();
    if (!block.querySelector("img") && /^(?:[DÐðĐđÃ\ufffd]\s*)+$/u.test(text)) block.remove();
  }
  const output = document.implementation.createHTMLDocument("");
  const fragment = output.createDocumentFragment();
  for (const child of Array.from(source.body.childNodes)) {
    const clean = cleanHtmlNode(child, output);
    if (clean) fragment.append(clean);
  }
  const container = output.createElement("div");
  container.append(fragment);
  return container.innerHTML;
}

function pastePlainText(text: string) {
  const temporary = document.createElement("div");
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (index) temporary.append(document.createElement("br"));
    temporary.append(document.createTextNode(line));
  }
  return temporary.innerHTML;
}

export default function RichTextEditor({ name, initialHtml = "" }: { name: string; initialHtml?: string }) {
  const editor = useRef<HTMLDivElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editor.current) editor.current.innerHTML = sanitizeHtml(initialHtml);
  }, [initialHtml]);
  function sync() {
    if (editor.current && hidden.current) hidden.current.value = sanitizeHtml(editor.current.innerHTML);
  }
  function command(cmd: string, value?: string) {
    editor.current?.focus();
    document.execCommand(cmd, false, value);
    sync();
  }
  async function attach(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      if (!["image/png", "image/jpeg", "image/gif"].includes(file.type) || file.size > 1500000) continue;
      const data = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(file);
      });
      command("insertHTML", '<img src="' + data + '" width="400" height="300"><br>');
    }
  }
  return <div className="rich-text-editor">
    <div className="letter-writing-toolbar" role="toolbar" aria-label="Text formatting">
      {([["bold","Bold"],["italic","Italic"],["underline","Underline"],["justifyLeft","Align left"],["justifyCenter","Align center"],["justifyRight","Align right"],["insertUnorderedList","Bulleted list"],["insertOrderedList","Numbered list"],["outdent","Outdent"],["indent","Indent"],["undo","Undo"],["redo","Redo"]] as const).map(([cmd,label]) =>
        <button key={cmd} type="button" aria-label={label} onMouseDown={(event) => event.preventDefault()} onClick={() => command(cmd)}>{label}</button>)}
      <label className="letter-tool-select">Size <select defaultValue="3" onChange={(event) => command("fontSize", event.target.value)}>{[[1,"8"],[2,"10"],[3,"12"],[4,"14"],[5,"18"],[6,"24"],[7,"36"]].map(([value,label]) => <option key={value} value={value}>{label} pt</option>)}</select></label>
      <select aria-label="Font family" defaultValue="" onChange={(event) => { command("fontName", event.target.value); event.currentTarget.value = ""; }}><option value="">Font family…</option>{fontChoices.map((font) => <option key={font} value={font}>{font}</option>)}</select>
      <label className="letter-tool-select">Text color <input type="color" aria-label="Text color" onChange={(event) => command("foreColor", event.target.value)} /></label>
      <label className="letter-tool-select">Attach image<input type="file" accept="image/png,image/jpeg,image/gif" multiple onChange={(event) => { void attach(event.target.files); event.currentTarget.value = ""; }} /></label>
    </div>
    <div ref={editor} className="quotation-writing-space" contentEditable suppressContentEditableWarning role="textbox" aria-label="Quotation introduction" aria-multiline="true" onInput={sync} onPaste={(event) => { event.preventDefault(); command("insertHTML", sanitizeHtml(event.clipboardData.getData("text/html") || pastePlainText(event.clipboardData.getData("text/plain")))); }} />
    <input ref={hidden} type="hidden" name={name} defaultValue={initialHtml} />
  </div>;
}
