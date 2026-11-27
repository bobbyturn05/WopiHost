const test = require('node:test');
const assert = require('node:assert/strict');
const { XMLParser } = require('fast-xml-parser');
const { getActionUrl, isDiscoveryReady, parseDiscovery } = require('../dist/discovery/discovery.utils');

function readDiscovery(xml) {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    parseAttributeValue: false,
  });
  return parseDiscovery(xml, 'external-https', parser);
}

const discoveryXml = `
<wopi-discovery>
  <proof-key exponent="AQAB" modulus="current-key" oldexponent="AQAB" oldmodulus="old-key" />
  <net-zone name="internal-http">
    <app name="PowerPoint">
      <action name="embedview" ext="pptx" urlsrc="http://internal.example.test/embed?" />
    </app>
  </net-zone>
  <net-zone name="external-https">
    <app name="PowerPoint">
      <action name="view" ext="pptx" urlsrc="https://office.example.test/view?" />
      <action name="embedview" ext="pptx" urlsrc="https://office.example.test/embed?" />
      <action name="edit" ext="pptx" urlsrc="https://office.example.test/edit?" />
    </app>
  </net-zone>
</wopi-discovery>`;

test('discovery selects the configured zone and prefers embedview', () => {
  const state = readDiscovery(discoveryXml);
  const allowedOrigins = new Set(['https://office.example.test']);

  assert.equal(isDiscoveryReady(state), true);
  assert.equal(getActionUrl(state, allowedOrigins, 'PPTX', 'view'), 'https://office.example.test/embed?');
  assert.equal(getActionUrl(state, allowedOrigins, '.pptx', 'edit'), 'https://office.example.test/edit?');
  assert.equal(state.oldProofKey.modulus, 'old-key');
});

test('discovery rejects an action outside the configured trusted origins', () => {
  const state = readDiscovery(discoveryXml.replaceAll('https://office.example.test/embed?', 'https://attacker.example.test/embed?'));

  assert.throws(
    () => getActionUrl(state, new Set(['https://office.example.test']), 'pptx', 'view'),
    /untrusted action URL/,
  );
});
