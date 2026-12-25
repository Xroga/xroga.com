import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, createVerify, generateKeyPairSync, verify } from 'node:crypto';
import { awsPlace, describedSignIn, keyFile, passwordTries, signAws, signByRecipe, signInLines, signOauth1, signedJwt, tokenAnswer } from './customApiSignIn.js';
import { dataToXml, looksLikeXml, xmlToData } from './customApiXml.js';

const AWS = { keyId: 'AKIDEXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', region: 'us-east-1', service: 'service' };

test('the AWS signature is the one in the published test suite', () => {
  const at = new Date('2015-08-30T12:36:00Z');
  const signature = (url: string) => /Signature=(\w+)/.exec(signAws({ url: new URL(url), method: 'GET', headers: {} }, AWS, at).Authorization!)?.[1];
  assert.equal(signature('https://example.amazonaws.com/'), '5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31'); // get-vanilla
  assert.equal(signature('https://example.amazonaws.com/?Param2=value2&Param1=value1'), 'b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500'); // get-vanilla-query-order-key-case
});

test('an Amazon address tells its service and region', () => {
  assert.deepEqual(awsPlace('bucket.s3.eu-west-1.amazonaws.com'), { region: 'eu-west-1', service: 's3' });
  assert.deepEqual(awsPlace('abc123.execute-api.us-gov-west-1.amazonaws.com'), { region: 'us-gov-west-1', service: 'execute-api' });
  assert.deepEqual(awsPlace('iam.amazonaws.com'), { region: 'us-east-1', service: 'iam' });
  assert.deepEqual(awsPlace('account.r2.cloudflarestorage.com'), {});
});

test('the OAuth 1 signature is the one in the published example', () => {
  // The example Twitter publishes in "Creating a signature".
  const headers = signOauth1({ url: new URL('https://api.twitter.com/1.1/statuses/update.json?include_entities=true'), method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: Buffer.from('status=Hello%20Ladies%20%2b%20Gentlemen%2c%20a%20signed%20OAuth%20request%21') },
  { consumerKey: 'xvz1evFS4wEEPTGEFPHBog', consumerSecret: 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw', token: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb', tokenSecret: 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE' },
  1318622958_000, 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg');
  assert.match(headers.Authorization!, /oauth_signature="hCtSmYh%2BiHYCEqBWrE7C7hYmtUk%3D"/);
});

test('a recipe from a manual signs what is really sent', () => {
  // The example Binance publishes for a signed request.
  const lines = signInLines('X-MBX-APIKEY: {key}\ntimestamp={timestampMs}\nsignature={signature}');
  const made = signByRecipe({ url: new URL('https://api.example.com/api/v3/order?symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000'), method: 'GET', headers: {} },
    { secret: 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j', keyId: 'the-key', text: '{query}', kind: 'hmac-sha256', form: 'hex', lines }, 1499827319559);
  assert.equal(made.url.searchParams.get('signature'), 'c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71');
  assert.equal(made.headers['X-MBX-APIKEY'], 'the-key');
  const wsse = signByRecipe({ url: new URL('https://api.example.com/x'), method: 'GET', headers: {} }, { secret: 's', keyId: 'user', text: '{nonce}{isoSeconds}{secret}', kind: 'sha1', form: 'base64 of hex',
    lines: signInLines('X-WSSE: UsernameToken Username="{key}", PasswordDigest="{signature}", Nonce="{nonce}", Created="{isoSeconds}"') }, 0, 'n');
  assert.match(wsse.headers['X-WSSE']!, /Username="user", PasswordDigest="[\w+/=]{56}", Nonce="n", Created="1970-01-01T00:00:00Z"/);
});

test('a signed statement fits its key', () => {
  const claims = signInLines('iss=me\naud=appstoreconnect-v1\nscope=["GET /v1/apps"]');
  for (const [alg, pair] of [['ES256', generateKeyPairSync('ec', { namedCurve: 'P-256' })], ['RS256', generateKeyPairSync('rsa', { modulusLength: 2048 })], ['EdDSA', generateKeyPairSync('ed25519')]] as const) {
    const [head, body, signature] = signedJwt({ secret: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string, keyId: 'k1', claims }, 1_700_000_000_000).split('.');
    assert.deepEqual(JSON.parse(Buffer.from(head!, 'base64url').toString()), { alg, typ: 'JWT', kid: 'k1' });
    assert.deepEqual(JSON.parse(Buffer.from(body!, 'base64url').toString()), { iat: 1_700_000_000, exp: 1_700_000_300, iss: 'me', aud: 'appstoreconnect-v1', scope: ['GET /v1/apps'] });
    const key = createPublicKey(pair.privateKey), text = Buffer.from(`${head}.${body}`), made = Buffer.from(signature!, 'base64url');
    assert.ok(alg === 'EdDSA' ? verify(null, text, key, made) : createVerify('sha256').update(text).verify(alg === 'ES256' ? { key, dsaEncoding: 'ieee-p1363' } : key, made));
  }
  assert.equal(JSON.parse(Buffer.from(signedJwt({ secret: `${'a'.repeat(24)}:${'b'.repeat(64)}`, claims: [] }).split('.')[0]!, 'base64url').toString()).kid, 'a'.repeat(24));
  assert.deepEqual(keyFile('{"private_key":"-----BEGIN","private_key_id":"i","client_email":"a@b.c","token_uri":"https://t.example/token"}'), { secret: '-----BEGIN', keyId: 'i', issuer: 'a@b.c', tokenUrl: 'https://t.example/token' });
  assert.equal(keyFile('plain'), undefined);
  assert.throws(() => signedJwt({ secret: '-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----', claims: [] }), /whole file/);
});

test('a sign-in with a name and password is asked for as described, as written, or in the two usual ways', () => {
  const who = { username: 'a@b.c', password: 'p&w' };
  assert.deepEqual(passwordTries({ ...who, fields: [] }).map(one => one.body), ['grant_type=password&username=a%40b.c&password=p%26w', '{"email":"a@b.c","password":"p&w"}']);
  assert.deepEqual(passwordTries({ ...who, fields: signInLines('credentials.user={username}\ncredentials.pass={password}\ncompany=9') }), [{ contentType: 'application/json', body: '{"credentials":{"user":"a@b.c","pass":"p&w"},"company":"9"}' }]);
  const spec = { paths: { '/auth/login': { post: { requestBody: { content: { 'application/json': { schema: { properties: { userName: {}, password: {} } } } } } } } } };
  const described = describedSignIn(spec, new URL('https://a.example/v1/auth/login'), one => one);
  assert.deepEqual(described, { user: 'userName', password: 'password', form: false });
  assert.deepEqual(passwordTries({ ...who, fields: [], described }).map(one => one.body), ['{"userName":"a@b.c","password":"p&w"}']);
  assert.throws(() => signInLines('no sign here'), /own line/);
  assert.equal(({} as { polluted?: string }).polluted, undefined);
  passwordTries({ ...who, fields: signInLines('__proto__.polluted={username}') });
  assert.equal(({} as { polluted?: string }).polluted, undefined);
});

test('the token is found in every answer such services give', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  const cases: Array<[unknown, string, number]> = [
    [{ access_token: 't1', expires_in: 3600, refresh_token: 'r' }, 't1', 3600], [{ Token: 't2', RefreshToken: 'r' }, 't2', 0], [{ tokens: { access: { token: 't3', expirySeconds: 60 } } }, 't3', 60],
    [{ data: { token: { access_token: 't4', expires_in: '90' } } }, 't4', 90], [{ token: 't5', expires: '2026-01-01T01:00:00Z' }, 't5', 3600], [{ accessToken: 't6', exp: now / 1000 + 120 }, 't6', 120],
    [{ responseStatus: 'SUCCESS', sessionId: 't7' }, 't7', 0], [{ authenticated_user: { user_key: 't8' } }, 't8', 0], [{ adaptiveAPIAccessToken: 't9' }, 't9', 0], ['  eyJhbGciOi.J9.abcdefgh\n', 'eyJhbGciOi.J9.abcdefgh', 0],
  ];
  for (const [answer, token, seconds] of cases) { const found = tokenAnswer(answer, now); assert.equal(found.token, token); assert.equal(Math.round(found.seconds), seconds, token); }
  assert.equal(tokenAnswer({ access_token: 'a', refresh_token: 'r' }).refresh, 'r');
  assert.equal(tokenAnswer({ error: 'invalid', token_type: 'x' }).token, undefined);
  assert.equal(tokenAnswer('Not signed in, sorry').token, undefined);
});

test('XML becomes data and data becomes XML, and nothing outside the text is opened', () => {
  const text = '<?xml version="1.0"?>\n<!-- c --><ns:Orders xmlns:ns="u" page="1"><Order id="7"><Name>A &amp; B &#233;</Name><Note><![CDATA[<b>]]></Note></Order><Order id="8"><Name/></Order><Total>2</Total></ns:Orders>';
  assert.equal(looksLikeXml('application/xml', text), true);
  assert.equal(looksLikeXml('text/html', '<html><body>'), false);
  assert.deepEqual(xmlToData(text), { Orders: { '@page': '1', Order: [{ '@id': '7', Name: 'A & B é', Note: '<b>' }, { '@id': '8', Name: '' }], Total: '2' } });
  assert.deepEqual(xmlToData('<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>'), { a: '&x;' });
  for (const broken of ['<a><b></a>', '<a>', 'plain', '<a/>x', '', `${'<a>'.repeat(600)}`]) assert.equal(xmlToData(broken), undefined, broken.slice(0, 20));
  const schema = { xml: { name: 'pet' }, properties: { id: { xml: { attribute: true } }, tags: { xml: { wrapped: true }, items: { xml: { name: 'tag' } } }, photo: { items: {} } } };
  assert.equal(dataToXml({ id: 3, name: 'A<B', tags: ['x', 'y'], photo: ['1', '2'] }, schema, 'pet'), '<?xml version="1.0" encoding="UTF-8"?><pet id="3"><name>A&lt;B</name><tags><tag>x</tag><tag>y</tag></tags><photo>1</photo><photo>2</photo></pet>');
  assert.equal(dataToXml({ 'a b': 1 }, {}, 'x'), undefined);
});
