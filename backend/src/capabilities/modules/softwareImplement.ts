import { capabilityId, type CapabilityDescriptor } from '../../ai/universal/capabilityRegistry.js';

export const softwareImplementCapability: CapabilityDescriptor = {
  id: capabilityId('software.implement'), version: '1.0.0', title: 'Software implementation',
  description: 'Build or change software that runs in this chat: websites, web tools, apps, games, browser extensions, scripts and whole projects, from a message, a picture, a repository or an open-source project. It looks up current package documentation and source, web API definitions, open-source projects and the person’s own connected database while building, then runs the result and repairs it.',
  inputMediaTypes: ['application/vnd.xroga.goal-contract+json'], outputMediaTypes: ['application/vnd.xroga.change-set+json'],
  effects: ['compute'], requiredAuthorities: ['model:execute' as never], risk: 'medium', health: () => 'available',
  cost: { meterId: 'provider.model-inference', estimateMicroUsd: () => 1_000 },
  validateInput: (value) => Boolean(value && typeof value === 'object'),
  validateOutput: (value) => Boolean(value && typeof value === 'object'),
  execute: async () => { throw new Error('software.implement is bound to the selected model at run time'); },
  discovery: { core: true, environments: ['browser', 'user-device', 'server'] },
};
