/**
 * BE-247: ошибка pg в ручных скриптах не попадает в вывод целиком (в `detail` бывают ПДн).
 * Проверка по тексту: часть скриптов запускать нельзя (зашитое подключение, чужие блокировки).
 */
import fs from "fs";
import path from "path";
import ts from "typescript";

const SCRIPTS_DIR = path.resolve(__dirname, "../../scripts");
const SCRIPTS = fs.readdirSync(SCRIPTS_DIR).filter((name) => /\.(ts|js)$/.test(name));

function nodesOf(root: ts.Node): ts.Node[] {
  const nodes: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    nodes.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return nodes;
}

const parse = (script: string): ts.SourceFile =>
  ts.createSourceFile(script, fs.readFileSync(path.join(SCRIPTS_DIR, script), "utf8"), ts.ScriptTarget.Latest, true);

const isConsoleMember = (node: ts.Node): node is ts.PropertyAccessExpression =>
  ts.isPropertyAccessExpression(node) && node.expression.getText() === "console";

/** Метод, которому передана функция: `x.catch(fn)` → "catch", `pool.on("error", fn)` → "on". */
function handlerOf(node: ts.Node): string | undefined {
  const call = node.parent;
  if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression)) return undefined;
  return call.expression.name.text;
}

/** Имена переменных, в которых лежит пойманная ошибка: catch, `.catch()`, `.on("error")`. */
function errorNames(nodes: ts.Node[]): Set<string> {
  const names = nodes.flatMap((node) => {
    if (ts.isCatchClause(node)) return node.variableDeclaration?.name.getText() ?? [];
    const isCallback = ts.isArrowFunction(node) || ts.isFunctionExpression(node);
    if (!isCallback || !["catch", "on"].includes(handlerOf(node) ?? "")) return [];
    return node.parameters[0]?.name.getText() ?? [];
  });
  return new Set(names);
}

/** Разрешены только `describeError(error)`, `error.code` и `error.name`. */
function isSafeUse(node: ts.Node): boolean {
  const { parent } = node;
  if (ts.isPropertyAccessExpression(parent)) return ["code", "name"].includes(parent.name.text);
  return ts.isCallExpression(parent) && /\bdescribeError\b/.test(parent.expression.getText());
}

function unsafeOutput(nodes: ts.Node[]): string[] {
  const errors = errorNames(nodes);
  return nodes.filter(isConsoleMember).flatMap((member) => {
    const call = member.parent;
    // `.catch(console.error)` напечатал бы ошибку целиком
    if (!ts.isCallExpression(call) || call.expression !== member) return [call.getText()];
    const leaks = call.arguments
      .flatMap(nodesOf)
      .some((node) => ts.isIdentifier(node) && errors.has(node.text) && !isSafeUse(node));
    return leaks ? [call.getText()] : [];
  });
}

/** Вызовы async-функций на верхнем уровне без `.catch`: отказ Node напечатал бы сам. */
function unhandledEntryPoints(source: ts.SourceFile): string[] {
  const asyncNames = new Set(
    source.statements
      .filter(ts.isFunctionDeclaration)
      .filter((fn) => fn.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword))
      .map((fn) => fn.name?.text),
  );
  return source.statements
    .filter(ts.isExpressionStatement)
    .map((statement) => statement.expression)
    .filter(ts.isCallExpression)
    .filter((call) => ts.isIdentifier(call.expression) && asyncNames.has(call.expression.text))
    .map((call) => call.getText());
}

/** Событие 'error' без подписчика Node печатает целиком: у пула и у взятого из него клиента. */
function missingErrorListeners(nodes: ts.Node[]): string[] {
  const calls = nodes.filter(ts.isCallExpression).map((call) => call.getText().replace(/'/g, '"'));
  const has = (prefix: string): boolean => calls.some((text) => text.startsWith(prefix));
  const missing: string[] = [];
  if (nodes.some((node) => ts.isNewExpression(node) && node.expression.getText().endsWith("Pool"))) {
    if (!has('pool.on("error"')) missing.push("pool.on");
  }
  if (has("pool.connect(") && !has('client.on("error"')) missing.push("client.on");
  return missing;
}

describe("вывод ошибок в ручных скриптах (BE-247)", () => {
  it("находит все скрипты", () => {
    expect(SCRIPTS).toEqual(expect.arrayContaining(["force-unlock.ts", "seed-schedules.js"]));
  });

  it.each(SCRIPTS)("%s не передаёт в console объект ошибки и error.message", (script) => {
    expect(unsafeOutput(nodesOf(parse(script)))).toEqual([]);
  });

  it.each(SCRIPTS)("%s ловит отказ точки входа", (script) => {
    expect(unhandledEntryPoints(parse(script))).toEqual([]);
  });

  it.each(SCRIPTS)("%s подписан на событие 'error' пула и клиента", (script) => {
    expect(missingErrorListeners(nodesOf(parse(script)))).toEqual([]);
  });
});
