import { convert, detectFormat, markdownToHtml, toMarkdown, toMathMl, toKatex, latexOfKatex } from "./src/formats/convert.js";

const md = "# Title\n\nSome **bold** text with $E=mc^2$ inline.\n\n$$\na^2+b^2=c^2\n$$\n";
console.log("detect(md) =", detectFormat(md));
console.log("detect(html) =", detectFormat("<h1>Hi</h1>"));
console.log("detect(mathml) =", detectFormat("<math><mi>x</mi></math>"));
console.log("detect(katex) =", detectFormat('<span class="katex"><span class="katex-mathml">'));

console.log("\n--- md -> html ---");
console.log(markdownToHtml(md));

console.log("\n--- html -> md ---");
console.log(toMarkdown('<h1>Title</h1><p>Some <strong>bold</strong> and math</p>'));

console.log("\n--- latex -> mathml ---");
const mml = toMathMl("E=mc^2", "latex");
console.log(mml);

console.log("\n--- mathml -> latex ---");
console.log(convert(mml, "mathml", "latex").text);

console.log("\n--- latex -> katex ---");
const kx = toKatex("E=mc^2", "latex");
console.log(kx.slice(0, 100));

console.log("\n--- katex -> latex (via annotation) ---");
console.log(JSON.stringify(latexOfKatex(kx)));

console.log("\n--- mathml -> katex -> mathml roundtrip ---");
const back = convert(kx, "katex", "mathml");
console.log(back.ok, back.text.slice(0, 120));

console.log("\n--- md -> html with math kept ---");
console.log(markdownToHtml("Value $x^2$ here.\n"));
