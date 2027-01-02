<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
                xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>
  <xsl:template match="/">
    <html xmlns="http://www.w3.org/1999/xhtml" lang="zh-CN">
      <head>
        <title><xsl:value-of select="/atom:feed/atom:title"/> · Atom 订阅源</title>
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <style type="text/css">
          :root {
            --bg: oklch(96% 0.005 298);
            --fg: oklch(25% 0.005 298);
            --muted: oklch(45% 0.005 298);
            --border: oklch(40% 0.005 298 / 0.16);
            --surface: oklch(40% 0.005 298 / 0.05);
            --hl: oklch(0.83 0.006 298 / 0.68);
          }
          @media (prefers-color-scheme: dark) {
            :root {
              --bg: oklch(22% 0.005 298);
              --fg: oklch(92% 0.005 298);
              --muted: oklch(72% 0.005 298);
              --border: oklch(77% 0.005 298 / 0.18);
              --surface: oklch(77% 0.005 298 / 0.07);
              --hl: oklch(0.52 0.007 298 / 0.44);
            }
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            background: var(--bg);
            color: var(--fg);
            font-family: ui-serif, Georgia, Cambria, "Songti SC", "Noto Serif CJK SC", serif;
            font-size: 16px;
            line-height: 1.75;
            -webkit-font-smoothing: antialiased;
          }
          .wrap {
            max-width: 720px;
            margin: 0 auto;
            padding: 36px 24px 64px;
          }
          .notice {
            padding: 14px 18px;
            border: 1px solid var(--border);
            border-radius: 8px;
            background: var(--surface);
            font-size: 14px;
            color: var(--muted);
            margin-bottom: 32px;
          }
          .notice strong { color: var(--fg); }
          header {
            padding-bottom: 24px;
            margin-bottom: 28px;
            border-bottom: 1px solid var(--border);
          }
          .badge {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 13px;
            color: var(--muted);
            margin-bottom: 8px;
          }
          h1 {
            margin: 0 0 8px;
            font-size: 28px;
            line-height: 1.3;
          }
          .desc {
            margin: 0 0 14px;
            color: var(--muted);
            font-size: 15px;
          }
          a {
            color: var(--fg);
            text-decoration: underline;
            text-decoration-color: var(--border);
            text-underline-offset: 4px;
            transition: background-color 0.15s ease;
          }
          a:hover {
            background: var(--hl);
            text-decoration-color: var(--fg);
          }
          h2 {
            margin: 0 0 20px;
            font-size: 16px;
            font-weight: 600;
            letter-spacing: 0.06em;
            color: var(--muted);
          }
          .item {
            padding: 16px 0;
            border-bottom: 1px solid var(--border);
          }
          .item:last-child { border-bottom: none; }
          .item h3 {
            margin: 0 0 6px;
            font-size: 18px;
            font-weight: 600;
            line-height: 1.45;
          }
          .meta {
            font-size: 13px;
            color: var(--muted);
            font-variant-numeric: tabular-nums;
          }
          .excerpt {
            margin: 8px 0 0;
            font-size: 14.5px;
            color: var(--muted);
          }
        </style>
      </head>
      <body>
        <div class="wrap">
          <nav class="notice" aria-label="订阅说明">
            <strong>这是本站的 Atom 1.0 全文订阅源。</strong>请复制浏览器地址栏中的链接，粘贴到 Follow、NetNewsWire、Inoreader、Feedly 等阅读器中即可订阅最新文章。
          </nav>
          <header>
            <div class="badge">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M4 11a9 9 0 0 1 9 9"/>
                <path d="M4 4a16 16 0 0 1 16 16"/>
                <circle cx="5" cy="19" r="1.25" fill="currentColor"/>
              </svg>
              <span>Atom 订阅预览</span>
            </div>
            <h1><xsl:value-of select="/atom:feed/atom:title"/></h1>
            <p class="desc"><xsl:value-of select="/atom:feed/atom:subtitle"/></p>
            <a>
              <xsl:attribute name="href">
                <xsl:value-of select="/atom:feed/atom:link[@rel='alternate']/@href"/>
              </xsl:attribute>
              访问博客首页 →
            </a>
          </header>
          <main>
            <h2>最近更新（共 <xsl:value-of select="count(/atom:feed/atom:entry)"/> 篇）</h2>
            <xsl:for-each select="/atom:feed/atom:entry">
              <article class="item">
                <h3>
                  <a>
                    <xsl:attribute name="href">
                      <xsl:value-of select="atom:link/@href"/>
                    </xsl:attribute>
                    <xsl:value-of select="atom:title"/>
                  </a>
                </h3>
                <div class="meta">发布于：<xsl:value-of select="substring(atom:published, 1, 10)"/></div>
                <xsl:if test="atom:summary">
                  <p class="excerpt"><xsl:value-of select="atom:summary"/></p>
                </xsl:if>
              </article>
            </xsl:for-each>
          </main>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
