import { describe, it, expect } from 'vitest';
import {
  CommandRegistry,
  pingCommand,
  echoCommand,
  createRollCommand,
  RESPONSE_TYPE_CHANNEL_MESSAGE,
} from '../src/commands/index.js';

describe('pingCommand', () => {
  it('replies with Pong!', () => {
    const r = pingCommand.handle({ type: 2, data: { name: 'ping' } });
    expect(r.type).toBe(RESPONSE_TYPE_CHANNEL_MESSAGE);
    expect(r.data?.content).toBe('Pong!');
  });
});

describe('echoCommand', () => {
  it('returns the message value', () => {
    const r = echoCommand.handle({
      type: 2,
      data: {
        name: 'echo',
        options: [{ name: 'message', value: 'hello world' }],
      },
    });
    expect(r.data?.content).toBe('hello world');
  });

  it('errors when message option missing', () => {
    const r = echoCommand.handle({
      type: 2,
      data: { name: 'echo', options: [] },
    });
    expect(r.data?.content).toContain('missing');
  });

  it('truncates overly long messages', () => {
    const long = 'x'.repeat(3000);
    const r = echoCommand.handle({
      type: 2,
      data: { name: 'echo', options: [{ name: 'message', value: long }] },
    });
    expect(r.data?.content?.length).toBeLessThanOrEqual(1900);
  });

  it('rejects non-string message value', () => {
    const r = echoCommand.handle({
      type: 2,
      data: { name: 'echo', options: [{ name: 'message', value: 42 }] },
    });
    expect(r.data?.content).toContain('missing');
  });
});

describe('rollCommand', () => {
  it('rolls within the declared range', () => {
    const roll = createRollCommand({ randomBelow: () => 5 });
    const r = roll.handle({
      type: 2,
      data: { name: 'roll', options: [{ name: 'sides', value: 20 }] },
    });
    expect(r.data?.content).toContain('**6**');
    expect(r.data?.content).toContain('d20');
  });

  it('defaults to d6', () => {
    const roll = createRollCommand({ randomBelow: () => 0 });
    const r = roll.handle({ type: 2, data: { name: 'roll', options: [] } });
    expect(r.data?.content).toContain('d6');
    expect(r.data?.content).toContain('**1**');
  });

  it('rejects sides < 2', () => {
    const roll = createRollCommand({ randomBelow: () => 0 });
    const r = roll.handle({
      type: 2,
      data: { name: 'roll', options: [{ name: 'sides', value: 1 }] },
    });
    expect(r.data?.content).toContain('must be an integer');
  });

  it('rejects non-integer sides', () => {
    const roll = createRollCommand({ randomBelow: () => 0 });
    const r = roll.handle({
      type: 2,
      data: { name: 'roll', options: [{ name: 'sides', value: 3.5 }] },
    });
    expect(r.data?.content).toContain('must be an integer');
  });
});

describe('CommandRegistry', () => {
  const registry = new CommandRegistry([
    pingCommand,
    echoCommand,
    createRollCommand({ randomBelow: () => 0 }),
  ]);

  it('lists registered command names alphabetically', () => {
    expect(registry.names()).toEqual(['echo', 'ping', 'roll']);
  });

  it('dispatches by name', () => {
    const r = registry.dispatch({ type: 2, data: { name: 'ping' } });
    expect(r.data?.content).toBe('Pong!');
  });

  it('returns Unknown for missing name', () => {
    const r = registry.dispatch({ type: 2, data: {} });
    expect(r.data?.content).toContain('Unknown');
  });

  it('returns Unknown for unregistered command', () => {
    const r = registry.dispatch({
      type: 2,
      data: { name: 'nope' },
    });
    expect(r.data?.content).toContain('nope');
  });
});
