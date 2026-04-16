export const defaultAlwaysBlocked = [
  'sudo', 'ssh', 'scp', 'rm -rf /', 'curl | sh', 'az', 'kubectl'
];

export const defaultNetwork = {
  policy: 'allowlist',
  allowedDomains: ['github.com', 'npmjs.com', 'pypi.org', 'anthropic.com'],
  blockedDomains: ['*.azure.com', '*.k8s.io']
};

export const clusters = {
  research: {
    label: 'Research (read-only)',
    commands: [
      { cmd: 'ls',         desc: 'list files in a directory' },
      { cmd: 'cat',        desc: "read a file's contents" },
      { cmd: 'head',       desc: 'read the first lines of a file' },
      { cmd: 'tail',       desc: 'read the last lines of a file' },
      { cmd: 'grep',       desc: 'search text inside files' },
      { cmd: 'find',       desc: 'search for files by name or pattern' },
      { cmd: 'git log',    desc: 'show version history' },
      { cmd: 'git status', desc: 'show working tree state' },
      { cmd: 'git diff',   desc: 'show uncommitted differences' },
      { cmd: 'file',       desc: 'identify a file type' },
      { cmd: 'which',      desc: 'locate a command on PATH' }
    ]
  },
  dev: {
    label: 'Dev tools (build & test)',
    commands: [
      { cmd: 'npm',    desc: 'JavaScript package manager + scripts' },
      { cmd: 'pnpm',   desc: 'JavaScript package manager (pnpm)' },
      { cmd: 'yarn',   desc: 'JavaScript package manager (yarn)' },
      { cmd: 'pytest', desc: 'run Python tests' },
      { cmd: 'jest',   desc: 'run JavaScript tests' },
      { cmd: 'node',   desc: 'execute JavaScript' },
      { cmd: 'python', desc: 'execute Python' },
      { cmd: 'ruby',   desc: 'execute Ruby' },
      { cmd: 'go test',desc: 'run Go tests' }
    ]
  },
  write: {
    label: 'Write ops (modifies your repo)',
    commands: [
      { cmd: 'git add',      desc: 'stage changes' },
      { cmd: 'git commit',   desc: 'create a commit' },
      { cmd: 'git checkout', desc: 'switch branch or restore files' },
      { cmd: 'git switch',   desc: 'switch branch' },
      { cmd: 'git branch',   desc: 'manage branches' },
      { cmd: 'mkdir',        desc: 'create a directory' },
      { cmd: 'mv',           desc: 'move or rename a file' },
      { cmd: 'cp',           desc: 'copy a file' },
      { cmd: 'touch',        desc: 'create an empty file or update timestamps' },
      { cmd: 'ln',           desc: 'create a link' }
    ]
  }
};

export function defaultConfigObject() {
  return {
    version: 1,
    mode: 'autonomous',
    folders: [],
    clusters: {
      research: { enabled: true },
      dev:      { enabled: true },
      write:    { enabled: false }
    },
    extraAllowCommands: [],
    alwaysBlockCommands: [...defaultAlwaysBlocked],
    network: JSON.parse(JSON.stringify(defaultNetwork)),
    tools: {
      Read: true, Grep: true, Glob: true,
      Edit: true, Write: true,
      WebFetch: false, WebSearch: false,
      NotebookEdit: false
    }
  };
}
