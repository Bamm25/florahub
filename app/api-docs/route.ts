export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SCALAR_CDN_URL =
  "https://cdn.jsdelivr.net/npm/@scalar/api-reference";

const HTML = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FloraHub API Reference</title>
  <style>
    :root {
      --scalar-font: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --scalar-font-code: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      --scalar-color-accent: #15803d;
    }
    body {
      margin: 0;
      padding: 0;
    }
  </style>
</head>
<body>
  <div id="app"></div>
  <script src="${SCALAR_CDN_URL}" crossorigin></script>
  <script>
    Scalar.createApiReference("#app", {
      url: "/api-docs/openapi.json",
      theme: "default",
      layout: "modern",
      darkMode: false,
      showSidebar: true,
      defaultOpenAllTags: false,
      hideModels: false,
      hideDownloadButton: false,
      hideClientButton: true,
      showDeveloperTools: "never",
      persistAuth: true,
      defaultHttpClient: {
        targetKey: "js",
        clientKey: "fetch",
      },
      metaData: {
        title: "FloraHub API Reference",
      },
    });
  </script>
</body>
</html>`;

// Menyajikan portal dokumentasi API modern (Scalar API Reference via CDN, tanpa dependency npm baru)
export async function GET() {
  return new Response(HTML, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
