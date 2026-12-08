import { describe, expect, it } from 'vitest';
import { sanitizeHtml } from '@/lib/format';

describe('sanitizeHtml link hrefs', () => {
  it('keeps http, https, mailto and relative links', () => {
    expect(sanitizeHtml('<a href="https://example.com">x</a>')).toContain(
      'href="https://example.com"',
    );
    expect(sanitizeHtml('<a href="http://example.com">x</a>')).toContain(
      'href="http://example.com"',
    );
    expect(sanitizeHtml('<a href="mailto:a@b.co">x</a>')).toContain(
      'href="mailto:a@b.co"',
    );
    expect(sanitizeHtml('<a href="/product/shirt">x</a>')).toContain(
      'href="/product/shirt"',
    );
  });

  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    '&#106;avascript:alert(1)',
    'java&#x09;script:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '//evil.example.com',
  ])('drops unsafe href %s', (href) => {
    const out = sanitizeHtml(`<a href="${href}">x</a>`);
    expect(out).not.toContain('href');
    expect(out).toContain('<a>x</a>');
  });
});

describe('sanitizeHtml structure', () => {
  it('keeps allowed tags and strips their attributes', () => {
    expect(sanitizeHtml('<p class="x" style="color:red">Hi <strong>there</strong><br/></p>')).toBe(
      '<p>Hi <strong>there</strong><br></p>',
    );
  });

  it('drops script, style and iframe elements with their contents', () => {
    expect(sanitizeHtml('a<script>alert(1)</script>b<style>p{}</style>c<iframe src="x"></iframe>d')).toBe(
      'abcd',
    );
    expect(sanitizeHtml('<SCRIPT type="text/javascript">x()</SCRIPT >ok')).toBe('ok');
  });

  it('drops an unclosed script element and everything after it', () => {
    expect(sanitizeHtml('<p>ok</p><script>alert(1)')).toBe('<p>ok</p>');
  });

  it('drops disallowed tags but keeps their text', () => {
    expect(sanitizeHtml('<h2>Title</h2><table><tr><td>cell</td></tr></table>')).toBe('Titlecell');
  });

  it.each([
    ['<p>ok</p><img src=x onerror=alert(1)', '<p>ok</p>&lt;img src=x onerror=alert(1)'],
    ['<p>ok</p><img src="x" onerror="alert(1)', '<p>ok</p>&lt;img src="x" onerror="alert(1)'],
    ['text <a href="https://x.example" onclick="y"', 'text &lt;a href="https://x.example" onclick="y"'],
  ])('escapes an unterminated tag so the page markup cannot complete it: %s', (input, expected) => {
    expect(sanitizeHtml(input)).toBe(expected);
    // Render it the way the product page does: inside a div, followed by more markup.
    const doc = new DOMParser().parseFromString(
      `<body><div>${sanitizeHtml(input)}</div><p>after</p></body>`,
      'text/html',
    );
    expect(doc.querySelectorAll('img, [onerror], [onclick]')).toHaveLength(0);
  });

  it('removes comments, including an unterminated one', () => {
    expect(sanitizeHtml('a<!-- hidden -->b')).toBe('ab');
    expect(sanitizeHtml('<p>ok</p><!-- swallow the rest of the page')).toBe('<p>ok</p>');
    expect(sanitizeHtml('<!DOCTYPE html><?xml version="1.0"?>x')).toBe('x');
  });

  it('does not let a quoted ">" end a tag early', () => {
    expect(sanitizeHtml('<p title="a>b" onclick="evil()">t</p>')).toBe('<p>t</p>');
    expect(sanitizeHtml('<a title="x>" href="https://ok.example">y</a>')).toBe(
      '<a href="https://ok.example" rel="noopener noreferrer">y</a>',
    );
  });

  it('escapes stray angle brackets in text', () => {
    expect(sanitizeHtml('<p>5 < 6 and 7 > 3</p>')).toBe('<p>5 &lt; 6 and 7 &gt; 3</p>');
  });

  it('keeps existing entities untouched', () => {
    expect(sanitizeHtml('<p>Caf&eacute; &amp; Bar &lt;3</p>')).toBe('<p>Caf&eacute; &amp; Bar &lt;3</p>');
  });

  it('reads only the real href attribute, quoted or unquoted', () => {
    expect(sanitizeHtml('<a data-href="https://ok.example">x</a>')).toBe('<a>x</a>');
    expect(sanitizeHtml('<a href=https://ok.example>x</a>')).toBe(
      '<a href="https://ok.example" rel="noopener noreferrer">x</a>',
    );
    expect(sanitizeHtml('<a href="https://ok.example/?q=&quot;x&quot;">x</a>')).toContain(
      'href="https://ok.example/?q=&quot;x&quot;"',
    );
  });

  it('drops a backslash path that browsers treat as protocol-relative', () => {
    expect(sanitizeHtml('<a href="/\\evil.example">x</a>')).toBe('<a>x</a>');
  });

  it('keeps WooCommerce price markup readable', () => {
    const priceHtml =
      '<del aria-hidden="true"><span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">&#36;</span>20.00</bdi></span></del> <ins><span class="woocommerce-Price-amount amount"><bdi><span class="woocommerce-Price-currencySymbol">&#36;</span>15.00</bdi></span></ins>';
    expect(sanitizeHtml(priceHtml)).toBe(
      '<del><span><span>&#36;</span>20.00</span></del> <ins><span><span>&#36;</span>15.00</span></ins>',
    );
  });
});

describe('sanitizeHtml tag balance', () => {
  it('drops closing tags that were never opened, so the page container stays intact', () => {
    expect(sanitizeHtml('<p>Hi</p></div></div><p>more</p>')).toBe('<p>Hi</p><p>more</p>');
    const doc = new DOMParser().parseFromString(
      `<body><main><div id="desc">${sanitizeHtml('x</div></main>y')}</div><p id="after">z</p></main></body>`,
      'text/html',
    );
    expect(doc.querySelector('#desc')?.textContent).toBe('xy');
    expect(doc.querySelector('main #after')).not.toBeNull();
  });

  it('closes tags left open, so a link does not swallow the rest of the page', () => {
    expect(sanitizeHtml('<p>See <a href="https://ok.example">our guide')).toBe(
      '<p>See <a href="https://ok.example" rel="noopener noreferrer">our guide</a></p>',
    );
  });

  it('closes every element left open, including repeated names', () => {
    expect(sanitizeHtml('<div><p><div>x')).toBe('<div><p><div>x</div></p></div>');
  });

  it('closes inner tags when an outer one closes first', () => {
    expect(sanitizeHtml('<b><i>x</b>y</i>')).toBe('<b><i>x</i></b>y');
  });
});

