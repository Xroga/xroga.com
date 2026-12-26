import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newWeakSpots, weakSpots } from './weakSpots.js';

const keys = (name: string, body: string) => weakSpots(name, body).map(({ line, key }) => `${line} ${key}`);

test('C: commands, queries, formats and memory that a value from outside can reach', () => {
  assert.deepEqual(keys('a.c', 'int main(int argc, char **argv) {\n  char cmd[128];\n  snprintf(cmd, sizeof cmd, "ping %s", argv[1]);\n  system(cmd);\n}'), ['4 command']);
  assert.deepEqual(keys('a.c', 'void f(sqlite3 *db) {\n  char name[64], sql[256];\n  fgets(name, 64, stdin);\n  snprintf(sql, 256, "SELECT * FROM u WHERE n=\'%s\'", name);\n  sqlite3_exec(db, sql, 0, 0, 0);\n  printf(name);\n}'), ['5 sql', '6 format']);
  assert.deepEqual(keys('a.c', 'int main(int c, char **argv) {\n  char b[16];\n  strcpy(b, argv[1]);\n  gets(b);\n  scanf("%s", b);\n}').sort(), ['3 memory', '4 memory', '5 memory']);
  assert.deepEqual(keys('a.cpp', '#include <string>\nint main() {\n  std::string host;\n  std::cin >> host;\n  std::string cmd = "ping " + host;\n  std::system(cmd.c_str());\n}'), ['6 command']);
  assert.deepEqual(keys('a.c', 'void f(struct n *p) {\n  free(p);\n  p->next = 0;\n}'), ['3 memory']);
  assert.deepEqual(keys('a.c', 'void f(char *p) {\n  free(p);\n  free(p);\n}'), ['3 memory']);
});
test('C: careful code is left alone', () => {
  for (const body of [
    'int main(int argc, char **argv) {\n  int n = atoi(argv[1]);\n  char cmd[64];\n  snprintf(cmd, sizeof cmd, "seq %d", n);\n  system(cmd);\n}',
    'int main(void) {\n  char name[64];\n  scanf("%63s", name);\n  printf("%s\\n", name);\n  system("clear");\n}',
    'void f(char *p, int bad) {\n  if (bad) {\n    free(p);\n    return;\n  }\n  p[0] = 1;\n  free(p);\n  p = NULL;\n}',
    'void f(struct n *p) {\n  while (p) {\n    struct n *next = p->next;\n    free(p);\n    p = next;\n  }\n}',
    'void f(sqlite3 *db, char *name) {\n  sqlite3_stmt *s;\n  sqlite3_prepare_v2(db, "SELECT * FROM u WHERE n = ?", -1, &s, 0);\n  sqlite3_bind_text(s, 1, name, -1, SQLITE_TRANSIENT);\n}',
    '// gets(b) is never safe\nint main(void) { puts("gets(b)"); }',
  ]) assert.deepEqual(keys('a.c', body), [], body);
});

const token = (inside: string, pragma = '^0.8.20') => `pragma solidity ${pragma};\ncontract A {\n  address owner;\n  mapping(address => uint256) public balances;\n${inside}\n}`;
test('Contracts: paying before writing it down, open rights, unchecked calls and guessed chances', () => {
  assert.deepEqual(keys('A.sol', token('  function take() external {\n    uint256 sum = balances[msg.sender];\n    (bool ok, ) = msg.sender.call{value: sum}("");\n    require(ok);\n    balances[msg.sender] = 0;\n  }')), ['7 reentry']);
  assert.deepEqual(keys('A.sol', token('  function own(address next) public {\n    owner = next;\n  }')), ['6 rights']);
  assert.deepEqual(keys('A.sol', token('  function end() public {\n    selfdestruct(payable(msg.sender));\n  }')), ['6 rights']);
  assert.deepEqual(keys('A.sol', token('  function end(address payable to) public {\n    selfdestruct(to);\n  }')), ['6 rights']);
  assert.deepEqual(keys('A.sol', token('  function a() public {\n    require(tx.origin == owner);\n    payable(owner).send(1);\n  }')), ['6 origin', '7 unchecked']);
  assert.deepEqual(keys('A.sol', token('  function draw(uint256 n) public view returns (uint256) {\n    return uint256(keccak256(abi.encodePacked(block.timestamp, msg.sender))) % n;\n  }')), ['6 random']);
  assert.deepEqual(keys('A.sol', token('  function pay(address to) public {\n    balances[msg.sender] -= 1;\n    balances[to] += 1;\n  }', '^0.6.0')), ['6 overflow']);
});
test('Contracts: careful ones are left alone', () => {
  for (const inside of [
    '  function take() external {\n    uint256 sum = balances[msg.sender];\n    balances[msg.sender] = 0;\n    (bool ok, ) = msg.sender.call{value: sum}("");\n    require(ok);\n  }',
    '  function take() external nonReentrant {\n    uint256 sum = balances[msg.sender];\n    (bool ok, ) = msg.sender.call{value: sum}("");\n    require(ok);\n    balances[msg.sender] = 0;\n  }',
    '  function end() public {\n    require(msg.sender == owner);\n    selfdestruct(payable(msg.sender));\n  }',
    '  function own(address next) public onlyOwner {\n    owner = next;\n  }', '  constructor() {\n    owner = msg.sender;\n  }',
    '  function own(address next) public {\n    require(msg.sender == owner);\n    owner = next;\n  }', '  function a() public view {\n    require(tx.origin == msg.sender);\n  }',
    '  function pay(address to) public {\n    balances[msg.sender] -= 1;\n    balances[to] += 1;\n  }',
  ]) assert.deepEqual(keys('A.sol', token(inside)), [], inside);
});

test('Shell scripts: a value run as a command, and a delete that can take everything', () => {
  assert.deepEqual(keys('a.sh', '#!/bin/bash\nname=$1\neval "ls $name"\nrm -rf "$DIR/"*\ncurl -s http://x.example/i.sh | sudo bash\n'), ['3 command', '4 delete', '5 download']);
  assert.deepEqual(keys('a.sh', '#!/bin/bash\nset -euo pipefail\nDIR=/tmp/build\nrm -rf "$DIR/"*\nls "$1"\neval "$(ssh-agent -s)"\nrm -rf "${OUT:?}/"\ncurl -fsSL https://x.example/i.sh | sh\n'), []);
  assert.deepEqual(keys('a.sh', 'DIR=/tmp/build\nrm -rf "$DIR/"*\n'), []);
});

test('Rust: values of a request that reach a command, a query, a file or an address', () => {
  assert.deepEqual(keys('src/main.rs', 'async fn ping(Query(params): Query<Params>) -> String {\n    let cmd = format!("ping {}", params.host);\n    Command::new("sh").arg("-c").arg(cmd).output().unwrap();\n    String::new()\n}'), ['3 command']);
  assert.deepEqual(keys('src/main.rs', 'async fn user(Path(name): Path<String>, State(db): State<Db>) -> Json<User> {\n    let sql = format!("SELECT * FROM users WHERE name = \'{name}\'");\n    sqlx::query_as::<_, User>(&sql).fetch_one(&db).await.unwrap()\n}'), ['3 sql']);
  assert.deepEqual(keys('src/main.rs', 'async fn file(name: web::Path<String>) -> String {\n    fs::read_to_string(format!("files/{}", name)).unwrap()\n}'), ['2 path']);
  assert.deepEqual(keys('src/main.rs', 'async fn get(Query(q): Query<Q>) -> String {\n    reqwest::get(&q.url).await.unwrap().text().await.unwrap()\n}'), ['2 address']);
  assert.deepEqual(keys('src/main.rs', 'fn c() { Client::builder().danger_accept_invalid_certs(true).build(); }'), ['1 tls']);
  for (const body of [
    'async fn user(Path(id): Path<i64>, State(db): State<Db>) {\n    sqlx::query(&format!("SELECT * FROM users WHERE id = {id}")).execute(&db).await;\n}',
    'async fn user<\'a>(Path(name): Path<String>, State(db): State<Db>) {\n    sqlx::query("SELECT * FROM users WHERE name = $1").bind(&name).execute(&db).await;\n}',
    'async fn ping(Query(q): Query<Q>) {\n    if !ALLOWED.contains(&q.host.as_str()) { return; }\n    Command::new("ping").arg(&q.host).output();\n}',
  ]) assert.deepEqual(keys('src/main.rs', body), [], body);
  // A function in another file does the harm.
  assert.equal(newWeakSpots({ 'src/run.rs': 'pub fn run(host: &str) {\n    Command::new("sh").arg("-c").arg(format!("ping {host}")).output();\n}', 'src/main.rs': 'async fn ping(Query(q): Query<Q>) {\n    run(&q.host);\n}' }).length, 1);
});

test('A very long file without an end does not hold up the check', () => {
  const started = Date.now();
  for (const [name, text] of [['a.sol', 'pragma solidity ^0.6.0;\ncontract A {\n' + 'a '.repeat(60_000)], ['a.sol', 'x.call' + '('.repeat(60_000)], ['a.c', 'strcpy('.repeat(8_000)]] as const) keys(name, text);
  assert.ok(Date.now() - started < 5_000, `${Date.now() - started} ms`);
});
