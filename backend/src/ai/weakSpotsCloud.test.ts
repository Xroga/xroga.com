import assert from 'node:assert/strict';
import test from 'node:test';
import { newWeakSpots, weakSpots } from './weakSpots.js';

const keys = (name: string, body: string) => weakSpots(name, body).map((spot) => `${spot.line} ${spot.key}`);

test('CloudFormation: open private ports, buckets, databases and rights are found, ordinary ones are not', () => {
  const stack = (rule: string) => `AWSTemplateFormatVersion: "2010-09-09"\nResources:\n  Web:\n    Type: AWS::EC2::SecurityGroup\n    Properties:\n      SecurityGroupIngress:\n${rule}`;
  assert.deepEqual(keys('stack.yaml', stack('        - IpProtocol: tcp\n          FromPort: 443\n          ToPort: 443\n          CidrIp: 0.0.0.0/0\n        - IpProtocol: tcp\n          FromPort: 22\n          ToPort: 22\n          CidrIp: 0.0.0.0/0\n')), ['14 port']);
  assert.deepEqual(keys('stack.yaml', stack('        - IpProtocol: tcp\n          FromPort: 22\n          ToPort: 22\n          CidrIp: 10.0.0.0/8\n      SecurityGroupEgress:\n        - IpProtocol: "-1"\n          CidrIp: 0.0.0.0/0\n')), []);
  assert.deepEqual(keys('s.yml', 'A:\n  Properties:\n    AccessControl: PublicRead\n    # PubliclyAccessible: true\nB:\n  PubliclyAccessible: true\n'), ['3 public', '6 port']);
  assert.deepEqual(keys('s.yml', 'Statement:\n  - Effect: Allow\n    Action: "*"\n    Resource: "*"\n  - Effect: Deny\n    Action: "*"\n    Resource: "*"\n  - Effect: Allow\n    Action: "s3:GetObject"\n    Resource: "*"\n'), ['3 rights']);
  const json = JSON.stringify({ AWSTemplateFormatVersion: '2010-09-09', Resources: { A: { SecurityGroupIngress: [{ IpProtocol: 'tcp', FromPort: 5432, ToPort: 5432, CidrIp: '0.0.0.0/0' }], SecurityGroupEgress: [{ IpProtocol: '-1', CidrIp: '0.0.0.0/0' }] } } }, null, 1);
  assert.deepEqual(weakSpots('stack.json', json).map((spot) => spot.key), ['port']);
  assert.deepEqual(keys('data.json', '{"AccessControl":"PublicRead"}'), [], 'a file that does not describe an account is left alone');
});

test('Azure, Google and Terraform', () => {
  const rule = (port: string, way = 'Inbound') => `resource n 'x' = {\n  properties: {\n    access: 'Allow'\n    direction: '${way}'\n    sourceAddressPrefix: '*'\n    destinationPortRange: '${port}'\n  }\n}\n`;
  assert.deepEqual(keys('main.bicep', rule('3389')), ['2 port']); assert.deepEqual(keys('main.bicep', rule('443')), []); assert.deepEqual(keys('main.bicep', rule('22', 'Outbound')), []);
  assert.deepEqual(keys('main.bicep', '// allowBlobPublicAccess: true\nproperties: { allowBlobPublicAccess: true }'), ['2 public']);
  const google = (port: string) => `resource "google_compute_firewall" "a" {\n  allow {\n    protocol = "tcp"\n    ports = ["${port}"]\n  }\n  source_ranges = ["0.0.0.0/0"]\n}\n`;
  assert.deepEqual(keys('a.tf', google('22')), ['1 port']); assert.deepEqual(keys('a.tf', google('443')), []);
  assert.deepEqual(keys('a.tf', 'resource "google_cloud_run_service_iam_member" "a" {\n  member = "allUsers"\n}\n'), [], 'a public website is meant to be public');
  assert.deepEqual(keys('a.tf', 'resource "google_storage_bucket_iam_member" "a" {\n  member = "allUsers"\n}\nresource "aws_db_instance" "b" {\n  publicly_accessible = true\n}\n').sort(), ['1 public', '5 port']);
  assert.deepEqual(keys('a.tf', 'data "aws_iam_policy_document" "a" {\n  statement {\n    actions = ["*"]\n    resources = ["*"]\n  }\n}\n'), ['2 rights']);
});

test('Kubernetes, Helm and Ansible', () => {
  assert.deepEqual(keys('chart/templates/app.yaml', 'metadata:\n  name: {{ .Release.Name }}\nspec:\n  volumes:\n    - name: a\n      hostPath:\n        path: /\n  containers:\n    - securityContext:\n        allowPrivilegeEscalation: true\n').sort(), ['10 rights', '6 rights']);
  assert.deepEqual(keys('role.yaml', 'rules:\n  - apiGroups: ["*"]\n    resources: ["*"]\n    verbs: ["*"]\n  - apiGroups: [""]\n    resources: ["pods"]\n    verbs: ["*"]\n'), ['4 rights']);
  assert.deepEqual(keys('play.yml', '- copy:\n    dest: /etc/a\n    mode: "0777"\n- uri:\n    url: https://a.b\n    validate_certs: no\n').sort(), ['3 rights', '6 tls']);
  assert.deepEqual(keys('values.yaml', 'image: a:1\nhostPath:\n  path: /data\nmode: 0644\n'), []);
  const old = 'B:\n  PubliclyAccessible: true\n'; assert.deepEqual(newWeakSpots({ 'a.yml': `${old}C: 1\n` }, { 'a.yml': old }), [], 'what was there before is not this change');
  const start = Date.now(); weakSpots('big.yaml', '- a: 1\n  CidrIp: 0.0.0.0/0\n'.repeat(9_000)); weakSpots('big.tf', '{ '.repeat(100_000)); assert.ok(Date.now() - start < 2_500, `${Date.now() - start} ms`);
});
