import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeInlineHref } from '../src/svelte/inline-dom.js';

test('normalizeInlineHref accepts safe http(s) URLs and upgrades bare domains', () => {
  assert.equal(normalizeInlineHref('https://example.com/docs?q=1#top'), 'https://example.com/docs?q=1#top');
  assert.equal(normalizeInlineHref('  http://localhost:5193/page  '), 'http://localhost:5193/page');
  assert.equal(normalizeInlineHref('example.com/guide'), 'https://example.com/guide');
  assert.equal(normalizeInlineHref('sub.domain.org:8080/a_(b)'), 'https://sub.domain.org:8080/a_(b)');
  assert.equal(normalizeInlineHref('localhost:3000/test'), 'https://localhost:3000/test');
});

test('normalizeInlineHref rejects unsafe schemes, whitespace, and malformed inputs', () => {
  const invalid = [
    '',
    '   ',
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'mailto:user@example.com',
    'https://example.com/has space',
    'https://example.com/"onclick=1',
    'https://example.com/<script>',
    'not-a-url',
    'http://',
  ];
  for (const raw of invalid) {
    assert.equal(normalizeInlineHref(raw), null, `expected ${JSON.stringify(raw)} to be rejected`);
  }
});
