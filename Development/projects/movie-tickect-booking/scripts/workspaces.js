#!/usr/bin/env node

const { spawn, spawnSync } = require('node:child_process');
const { existsSync, readdirSync, readFileSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const command = process.argv[2];
const args = process.argv.slice(3);

if (!command) {
  console.error('Usage: node scripts/workspaces.js <build|dev|test|lint|clean> [--services service-a,service-b] [--all]');
  process.exit(1);
}

const packageDirs = workspaceDirs('packages');
const appDirs = workspaceDirs('apps');

const packageWorkspaces = packageDirs.map(readWorkspace).filter(Boolean);
const appWorkspaces = appDirs.map(readWorkspace).filter(Boolean);
const orderedWorkspaces =
  command === 'dev' ? appWorkspaces : sortByLocalDependencies([...packageWorkspaces, ...appWorkspaces]);

if (command === 'dev') {
  runDev(filterDevWorkspaces(orderedWorkspaces.filter((workspace) => workspace.scripts.dev)));
} else {
  runSequential(command, orderedWorkspaces.filter((workspace) => workspace.scripts[command]));
}

function filterDevWorkspaces(workspaces) {
  if (args.includes('--all')) {
    return workspaces;
  }

  const servicesArg = args.find((arg) => arg.startsWith('--services='));
  const serviceNames = servicesArg
    ? servicesArg.split('=')[1].split(',').map((service) => service.trim()).filter(Boolean)
    : [];

  if (serviceNames.length === 0) {
    return workspaces;
  }

  const requested = new Set(serviceNames.map((service) =>
    service.startsWith('@movie-ticket/') ? service : `@movie-ticket/${service}`,
  ));

  return workspaces.filter((workspace) => requested.has(workspace.name));
}

function workspaceDirs(group) {
  const dir = path.join(root, group);

  if (!existsSync(dir)) {
    return [];
  }

  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(dir, entry.name))
    .filter((workspaceDir) => existsSync(path.join(workspaceDir, 'package.json')))
    .sort();
}

function readWorkspace(workspaceDir) {
  const packageJson = JSON.parse(readFileSync(path.join(workspaceDir, 'package.json'), 'utf8'));

  return {
    dir: workspaceDir,
    name: packageJson.name,
    dependencies: {
      ...packageJson.dependencies,
      ...packageJson.devDependencies,
      ...packageJson.peerDependencies,
    },
    scripts: packageJson.scripts || {},
  };
}

function sortByLocalDependencies(workspaces) {
  const workspaceNames = new Set(workspaces.map((workspace) => workspace.name));
  const remaining = new Map(workspaces.map((workspace) => [workspace.name, workspace]));
  const sorted = [];

  while (remaining.size > 0) {
    let progressed = false;

    for (const [name, workspace] of remaining) {
      const localDeps = Object.keys(workspace.dependencies).filter((dependency) => workspaceNames.has(dependency));
      const dependenciesAreBuilt = localDeps.every((dependency) =>
        sorted.some((sortedWorkspace) => sortedWorkspace.name === dependency),
      );

      if (dependenciesAreBuilt) {
        sorted.push(workspace);
        remaining.delete(name);
        progressed = true;
      }
    }

    if (!progressed) {
      throw new Error(`Unable to resolve workspace dependency order: ${Array.from(remaining.keys()).join(', ')}`);
    }
  }

  return sorted;
}

function runSequential(script, workspaces) {
  if (workspaces.length === 0) {
    console.log(`No workspaces define "${script}".`);
    return;
  }

  for (const workspace of workspaces) {
    if (script === 'test' && !hasSpecFiles(path.join(workspace.dir, 'src'))) {
      console.log(`\n> ${workspace.name} test`);
      console.log('Skipping; no spec files found.');
      continue;
    }

    if (script === 'test:e2e' && !existsSync(path.join(workspace.dir, 'jest-e2e.json'))) {
      console.log(`\n> ${workspace.name} test:e2e`);
      console.log('Skipping; jest-e2e.json not found.');
      continue;
    }

    if (script === 'lint' && !hasLocalBinary('eslint')) {
      console.log(`\n> ${workspace.name} lint`);
      console.log('Skipping; eslint is not installed.');
      continue;
    }

    console.log(`\n> ${workspace.name} ${script}`);

    const result = spawnSync('npm', ['--workspace', workspace.name, 'run', script], {
      cwd: root,
      stdio: 'inherit',
      env: process.env,
    });

    if (result.status !== 0) {
      process.exit(result.status || 1);
    }
  }
}

function hasLocalBinary(binaryName) {
  return existsSync(path.join(root, 'node_modules', '.bin', binaryName));
}

function hasSpecFiles(dir) {
  if (!existsSync(dir)) {
    return false;
  }

  const entries = readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = path.join(dir, entry.name);

    if (entry.isDirectory() && hasSpecFiles(entryPath)) {
      return true;
    }

    if (entry.isFile() && /\.spec\.ts$/.test(entry.name)) {
      return true;
    }
  }

  return false;
}

function runDev(workspaces) {
  if (workspaces.length === 0) {
    console.log('No app workspaces define "dev".');
    return;
  }

  let shuttingDown = false;
  const children = workspaces.map((workspace) => {
    console.log(`Starting ${workspace.name}`);

    const child = spawn('npm', ['--workspace', workspace.name, 'run', 'dev'], {
      cwd: root,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    pipeWithPrefix(child.stdout, workspace.name);
    pipeWithPrefix(child.stderr, workspace.name);

    child.on('exit', (code, signal) => {
      if (shuttingDown) {
        return;
      }

      const detail = signal ? `signal ${signal}` : `exit code ${code}`;
      console.error(`${workspace.name} stopped with ${detail}.`);
      shutdown(code || 1);
    });

    return child;
  });

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  function shutdown(code) {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;

    for (const child of children) {
      if (!child.killed) {
        child.kill('SIGTERM');
      }
    }

    setTimeout(() => process.exit(code), 500);
  }
}

function pipeWithPrefix(stream, prefix) {
  let buffered = '';

  stream.on('data', (chunk) => {
    buffered += chunk.toString();
    const lines = buffered.split(/\r?\n/);
    buffered = lines.pop() || '';

    for (const line of lines) {
      if (line.length > 0) {
        console.log(`[${prefix}] ${line}`);
      }
    }
  });
}
