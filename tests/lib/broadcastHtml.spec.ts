import { describe, it, expect } from 'vitest';
import {
  BROADCAST_MAX_IMAGES,
  broadcastHtmlToText,
  safeHref,
  safeImageSrc,
  sanitizeBroadcastHtml,
} from '../../functions/src/broadcastHtml';

const IMG =
  'https://firebasestorage.googleapis.com/v0/b/bucket/o/users%2Fa%2Fbroadcast%2F1.jpg?alt=media&token=t';
const IMG_ATTR = IMG.replace(/&/g, '&amp;');

describe('sanitizeBroadcastHtml: what the editor produces stays', () => {
  it('keeps paragraphs, bold, italic, underline, lists, line breaks', () => {
    const html =
      '<p>Hallo <strong>fett</strong> <em>kursiv</em> <u>unter</u><br>Zeile</p>' +
      '<ul><li><p>eins</p></li></ul><ol><li><p>zwei</p></li></ol>';
    expect(sanitizeBroadcastHtml(html)).toBe(html);
  });

  it('writes b / i as strong / em', () => {
    expect(sanitizeBroadcastHtml('<b>a</b><i>b</i>')).toBe('<strong>a</strong><em>b</em>');
  });

  it('keeps https and mailto links, opening in a new tab; http is upgraded', () => {
    expect(sanitizeBroadcastHtml('<a href="https://thetribe.at/x?a=1&amp;b=2">hier</a>')).toBe(
      '<a href="https://thetribe.at/x?a=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow">hier</a>'
    );
    expect(sanitizeBroadcastHtml('<a href="http://thetribe.at">x</a>')).toContain(
      'href="https://thetribe.at"'
    );
    expect(sanitizeBroadcastHtml('<a href="mailto:info@thetribe.at">Mail</a>')).toContain(
      'href="mailto:info@thetribe.at"'
    );
  });

  it('keeps Storage pictures with alt and pixel sizes, nothing else', () => {
    expect(
      sanitizeBroadcastHtml(
        `<p><img src="${IMG_ATTR}" alt="Foto" class="rte-embedded-image" width="300" height="200px" onerror="x()"></p>`
      )
    ).toBe(`<p><img src="${IMG_ATTR}" alt="Foto" width="300"></p>`);
  });
});

describe('sanitizeBroadcastHtml: attacks are neutralised', () => {
  it.each([
    ['script block', '<p>a</p><script>alert(1)</script>', '<p>a</p>'],
    ['unclosed script', '<p>a</p><script>alert(1)', '<p>a</p>'],
    ['style block', '<style>body{display:none}</style>b', 'b'],
    ['iframe', '<iframe src="https://evil"></iframe>c', 'c'],
    ['svg with handler', '<svg onload="x()"><circle/></svg>d', 'd'],
    ['comment', 'e<!-- <img src=x onerror=y> -->', 'e'],
    ['event handler on allowed tag', '<p onclick="x()">f</p>', '<p>f</p>'],
    ['style attribute', '<strong style="color:red">g</strong>', '<strong>g</strong>'],
    ['unknown tag keeps its text', '<div><span>h</span></div>', 'h'],
    ['javascript link', '<a href="javascript:alert(1)">i</a>', 'i'],
    ['obfuscated javascript link', '<a href="java&#x09;script:alert(1)">j</a>', 'j'],
    ['data link', '<a href="data:text/html,<b>x</b>">k</a>', 'k'],
    ['protocol-relative link', '<a href="//evil.example">l</a>', 'l'],
    ['foreign picture', '<img src="https://evil.example/p.png">m', 'm'],
    ['data picture', '<img src="data:image/png;base64,AAAA">n', 'n'],
    ['http storage picture', '<img src="http://firebasestorage.googleapis.com/x">o', 'o'],
    [
      'escaped markup stays text',
      '&lt;script&gt;alert(1)&lt;/script&gt;',
      '&lt;script&gt;alert(1)&lt;/script&gt;',
    ],
    ['stray angle brackets', 'a < b > c', 'a &lt; b &gt; c'],
    ['broken tag', '<img src=x onerror=alert(1)', '&lt;img src=x onerror=alert(1)'],
    [
      'quote breaking out of alt',
      `<img src="${IMG_ATTR}" alt='"><b onclick=x>'>`,
      `<img src="${IMG_ATTR}" alt="&quot;&gt;&lt;b onclick=x&gt;">`,
    ],
  ])('%s', (_label, input, expected) => {
    expect(sanitizeBroadcastHtml(input)).toBe(expected);
  });

  it('closes every opened tag and ignores stray closing tags', () => {
    expect(sanitizeBroadcastHtml('<p><strong>a</p>b</em>')).toBe('<p><strong>a</strong></p>b');
    expect(sanitizeBroadcastHtml('<ul><li>x')).toBe('<ul><li>x</li></ul>');
  });

  it('does not nest links', () => {
    expect(sanitizeBroadcastHtml('<a href="https://a.at">x<a href="https://b.at">y</a></a>')).toBe(
      '<a href="https://a.at" target="_blank" rel="noopener noreferrer nofollow">xy</a>'
    );
  });

  it('caps the number of pictures and refuses non-strings and huge input', () => {
    const many = `<img src="${IMG_ATTR}">`.repeat(BROADCAST_MAX_IMAGES + 3);
    expect(sanitizeBroadcastHtml(many).match(/<img/g)).toHaveLength(BROADCAST_MAX_IMAGES);
    expect(sanitizeBroadcastHtml({ html: '<p>x</p>' })).toBe('');
    expect(sanitizeBroadcastHtml('x'.repeat(50_001))).toBe('');
  });

  it('url checks', () => {
    expect(safeHref(' https://a.at ')).toBe('https://a.at');
    expect(safeHref('vbscript:x')).toBeNull();
    expect(safeImageSrc(IMG)).toBe(IMG);
    expect(safeImageSrc('https://firebasestorage.googleapis.com.evil.at/x')).toBeNull();
  });
});

describe('broadcastHtmlToText', () => {
  it('turns paragraphs, lists, breaks and pictures into readable plain text', () => {
    expect(
      broadcastHtmlToText(
        `<p>Hallo &amp; <strong>willkommen</strong><br>zweite Zeile</p><ul><li><p>eins</p></li><li><p>zwei</p></li></ul><p><img src="${IMG_ATTR}"> Schau</p>`
      )
    ).toBe('Hallo & willkommen\nzweite Zeile\n\n• eins\n• zwei\n\n[Bild] Schau');
  });
});
