import { readFileSync } from "fs";
import { join } from "path";

// [R-91] Сайт показывают в рамке только он сам и console.nodeport.ru: чужой сайт не положит невидимую рамку поверх приманки
// (кликджекинг). Сторож читает nginx.conf образа: красный тест = рамку снова может взять любой сайт.
const CSP = `add_header Content-Security-Policy "frame-ancestors 'self' https://console.nodeport.ru" always`;

type Block = { head: string; directives: string[]; children: Block[] };

/** Блоки и директивы nginx.conf: комментарии прочь, «;» и скобки внутри кавычек — часть значения. */
function parse(text: string): Block {
  const root: Block = { head: "", directives: [], children: [] };
  const stack = [root];
  let buf = "";
  let quoted = false;
  let comment = false;
  for (const ch of text) {
    if (comment) {
      if (ch === "\n") comment = false;
      continue;
    }
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === "#") comment = true;
    else if (!quoted && ch === "{") {
      const block: Block = { head: buf.trim().replace(/\s+/g, " "), directives: [], children: [] };
      stack[stack.length - 1].children.push(block);
      stack.push(block);
      buf = "";
    } else if (!quoted && ch === ";") {
      stack[stack.length - 1].directives.push(buf.trim().replace(/\s+/g, " "));
      buf = "";
    } else if (!quoted && ch === "}") {
      stack.pop();
      buf = "";
    } else buf += ch;
  }
  return root;
}

const server = parse(readFileSync(join(process.cwd(), "nginx.conf"), "utf-8")).children.find((b) => b.head === "server");
const locations = server?.children.filter((b) => b.head.startsWith("location ")) ?? [];
const headers = (block: Block) => block.directives.filter((d) => d.startsWith("add_header "));
const location = (path: string) => locations.find((b) => b.head === `location ${path}`);
const everywhere = (block: Block): string[] => [...block.directives, ...block.children.flatMap(everywhere)];

describe("[R-91] сайт не открывается в рамке чужого сайта — nginx.conf", () => {
  it("[R-91.1] сервер отдаёт frame-ancestors: сам сайт и console, на любой ответ (always)", () => {
    expect(server?.directives.filter((d) => d === CSP)).toHaveLength(1);
  });

  it("[R-91.1] в каждом location со своим add_header строка повторена — nginx не наследует туда add_header сервера", () => {
    const own = locations.filter((b) => headers(b).length > 0);
    expect(own.length).toBeGreaterThan(0);
    for (const block of own) expect(block.directives.filter((d) => d === CSP), block.head).toHaveLength(1);
  });

  it("[R-91.1] в ответе один Content-Security-Policy: в каждом месте не больше одной такой строки", () => {
    for (const block of [server!, ...locations])
      expect(headers(block).filter((d) => /^add_header content-security-policy /i.test(d)).length, block.head).toBeLessThanOrEqual(1);
  });

  it("[R-91.4] X-Frame-Options не ставится — он запретил бы и console", () => {
    expect(everywhere(server!).filter((d) => /x-frame-options/i.test(d))).toEqual([]);
  });

  it("[R-91.1] кэш (R-53) — как раньше: файлы сборки на год, страница без кэша", () => {
    expect(headers(location("/static/")!)).toContain('add_header Cache-Control "public, max-age=31536000, immutable"');
    expect(headers(location("/")!)).toContain('add_header Cache-Control "no-cache"');
  });
});
