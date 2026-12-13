// Exercise an explicitly allowed address outside the default host set.
// macOS does not assign 127.0.0.2 by default. A mapped loopback address
// reaches the local machine without adding an alias or exposing a LAN port.
export const extraHost = process.platform === 'darwin' ? '::ffff:7f00:1' : '127.0.0.2'
export const extraAuthority = extraHost.includes(':') ? `[${extraHost}]` : extraHost
