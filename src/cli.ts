#!/usr/bin/env bun
import type { Command, CommandPayload, CommandResult } from './types';

const SOCKET_PATH = '/tmp/nous-os.sock';

interface CliRequest {
  command: 'browser-javascript' | 'status' | 'list' | 'restart';
  urlPattern?: string;
  code?: string;
}

function output(data: unknown): void {
  console.log(JSON.stringify(data));
}

function errorOutput(error: string): void {
  console.log(JSON.stringify({ error }));
  process.exit(1);
}

async function ipcRequest<T>(
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  const response = await fetch(`http://localhost${path}`, {
    method,
    unix: SOCKET_PATH,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  } as RequestInit);

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error((error as { error?: string }).error ?? `Request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

async function sendBrowserJavascript(urlPattern: string, code: string): Promise<void> {
  const payload: CommandPayload = {
    code,
    urlPattern,
  };

  const result = await ipcRequest<CommandResult>('POST', '/command', payload);
  output(result);
}

async function checkStatus(): Promise<void> {
  try {
    await ipcRequest<Command[]>('GET', '/commands?url=');
    output({ status: 'running' });
  } catch {
    output({ status: 'stopped' });
    process.exit(1);
  }
}

async function listCommands(): Promise<void> {
  const commands = await ipcRequest<Command[]>('GET', '/commands?url=');
  output({ commands });
}

async function restart(): Promise<void> {
  errorOutput('restart not implemented');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    errorOutput('expected JSON input');
  }

  let request: CliRequest;
  try {
    request = JSON.parse(args[0]);
  } catch {
    errorOutput('invalid JSON input');
    return;
  }

  if (!request.command) {
    errorOutput('missing "command" field');
  }

  try {
    switch (request.command) {
      case 'browser-javascript': {
        if (!request.urlPattern || !request.code) {
          errorOutput('browser-javascript requires "urlPattern" and "code" fields');
        }
        await sendBrowserJavascript(request.urlPattern!, request.code!);
        break;
      }

      case 'status': {
        await checkStatus();
        break;
      }

      case 'list': {
        await listCommands();
        break;
      }

      case 'restart': {
        await restart();
        break;
      }

      default: {
        errorOutput(`unknown command: ${request.command}`);
      }
    }
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    const msg = err.message ?? '';
    if (err.code === 'ENOENT' || err.code === 'ECONNREFUSED' ||
        msg.includes('Was there a typo') || msg.includes('ENOENT')) {
      errorOutput('server not running');
    }
    errorOutput(msg);
  }
}

main();
