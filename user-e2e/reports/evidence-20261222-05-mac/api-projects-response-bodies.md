# /api/projects 响应体提取（三腿 trace.zip 内嵌 network 快照）

来源：--trace on 诊断轮（2026-12-22，独占机时），每腿 4 次 /api/projects 调用（3×列表 + 1×candidate trust 探针）。

## wtrust1.pw.ts-T01-a-切换→取消：零跳转零记最近零写信任

- `/api/projects` =>
  ```json
  {"current":{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/decoy","name":"decoy","available":true,"isCurrent":true},"recent":[{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/decoy","name":"decoy","available":true,"isCurrent":true},{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/candidate","name":"candidate","available":true,"isCurrent":false}],"platform":"darwin","picker":false,"manager":false,"vscode":false,"terminal":false}
  ```
- `/api/projects` =>
  ```json
  {"current":{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/decoy","name":"decoy","available":true,"isCurrent":true},"recent":[{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/decoy","name":"decoy","available":true,"isCurrent":true},{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/candidate","name":"candidate","available":true,"isCurrent":false}],"platform":"darwin","picker":false,"manager":false,"vscode":false,"terminal":false}
  ```
- `/api/projects` =>
  ```json
  {"current":{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/decoy","name":"decoy","available":true,"isCurrent":true},"recent":[{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/decoy","name":"decoy","available":true,"isCurrent":true},{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/candidate","name":"candidate","available":true,"isCurrent":false}],"platform":"darwin","picker":false,"manager":false,"vscode":false,"terminal":false,"selectionRef":"f98966d5-0711-4786-9837-9380f6787f18","candidate":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/candidate"}
  ```
- `/api/projects` =>
  ```json
  {"candidate":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-hE16bM/candidate","trust":{"trustAvailable":false,"reason":"unavailable","version":"0.1.156"}}
  ```

## wtrust1.pw.ts-T02-a-信任并打开：-fcd32-nted-revision-bump-切换实例会话可用

- `/api/projects` =>
  ```json
  {"current":{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/decoy","name":"decoy","available":true,"isCurrent":true},"recent":[{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/decoy","name":"decoy","available":true,"isCurrent":true},{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/candidate","name":"candidate","available":true,"isCurrent":false}],"platform":"darwin","picker":false,"manager":false,"vscode":false,"terminal":false}
  ```
- `/api/projects` =>
  ```json
  {"current":{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/decoy","name":"decoy","available":true,"isCurrent":true},"recent":[{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/decoy","name":"decoy","available":true,"isCurrent":true},{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/candidate","name":"candidate","available":true,"isCurrent":false}],"platform":"darwin","picker":false,"manager":false,"vscode":false,"terminal":false}
  ```
- `/api/projects` =>
  ```json
  {"current":{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/decoy","name":"decoy","available":true,"isCurrent":true},"recent":[{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/decoy","name":"decoy","available":true,"isCurrent":true},{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/candidate","name":"candidate","available":true,"isCurrent":false}],"platform":"darwin","picker":false,"manager":false,"vscode":false,"terminal":false,"selectionRef":"29f8a1ed-8163-4b0c-990f-f10a6397d2cf","candidate":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/candidate"}
  ```
- `/api/projects` =>
  ```json
  {"candidate":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-qtTvYe/candidate","trust":{"trustAvailable":false,"reason":"unavailable","version":"0.1.156"}}
  ```

## wtrust1.pw.ts-T02-c-写失败（st-54417-r）：trust-error-显文-仅打开可用-零伪造

- `/api/projects` =>
  ```json
  {"current":{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/decoy","name":"decoy","available":true,"isCurrent":true},"recent":[{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/decoy","name":"decoy","available":true,"isCurrent":true},{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/candidate","name":"candidate","available":true,"isCurrent":false}],"platform":"darwin","picker":false,"manager":false,"vscode":false,"terminal":false}
  ```
- `/api/projects` =>
  ```json
  {"current":{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/decoy","name":"decoy","available":true,"isCurrent":true},"recent":[{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/decoy","name":"decoy","available":true,"isCurrent":true},{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/candidate","name":"candidate","available":true,"isCurrent":false}],"platform":"darwin","picker":false,"manager":false,"vscode":false,"terminal":false}
  ```
- `/api/projects` =>
  ```json
  {"current":{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/decoy","name":"decoy","available":true,"isCurrent":true},"recent":[{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/decoy","name":"decoy","available":true,"isCurrent":true},{"path":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/candidate","name":"candidate","available":true,"isCurrent":false}],"platform":"darwin","picker":false,"manager":false,"vscode":false,"terminal":false,"selectionRef":"6ff61028-11bf-4772-aa99-1eb928468d29","candidate":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/candidate"}
  ```
- `/api/projects` =>
  ```json
  {"candidate":"/private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/candidate","trust":{"trustAvailable":false,"reason":"unavailable","version":"0.1.156"}}
  ```
