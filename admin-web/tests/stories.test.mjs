import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("story badges use the aggregate count, even when viewedBy contains only me", async () => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { StoriesView } = await vite.ssrLoadModule("/src/pages/StoriesView.tsx");
    const { ToastProvider } = await vite.ssrLoadModule("/src/context/ToastContext.tsx");
    const story = {
      title: "Test", description: "", viewedBy: ["me"], viewed: true,
      createdAt: "2026-01-01", expiresAt: "2026-01-02",
    };
    const stories = [{ ...story, id: "1", viewCount: 42 }, { ...story, id: "2" }];
    const html = renderToStaticMarkup(
      createElement(ToastProvider, null, createElement(StoriesView, { stories })),
    );
    const counts = [...html.matchAll(/aria-label="(?:Views|Просмотры)">(\d+)<\/output>/g)];
    assert.deepEqual(counts.map(match => match[1]), ["42", "0"]);
  } finally {
    await vite.close();
  }
});
