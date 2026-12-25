import { capabilityId, type CapabilityDescriptor } from '../../ai/universal/capabilityRegistry.js';

/**
 * Work that has to happen on the person's own computer. The planner naming it is what lets a request that only needs
 * something built go straight to the builder, without a second model call asking who should take it.
 */
export const computerUseCapability: CapabilityDescriptor = {
  id: capabilityId('computer.use'), version: '1.0.0', title: 'Work on the person’s computer',
  description: 'Select this, in addition to any other capability, only when the request asks to do something on the person’s own computer: its files, folders, desktop, installed programs, terminal or settings, including saving or running something there. Never select it merely because something is to be built.',
  inputMediaTypes: ['application/vnd.xroga.computer-request+json'], outputMediaTypes: ['application/vnd.xroga.computer-result+json'],
  effects: ['compute'], requiredAuthorities: ['model:execute' as never], risk: 'medium', health: () => 'available',
  cost: { meterId: 'provider.computer-step', estimateMicroUsd: () => 0 },
  validateInput: (value) => Boolean(value && typeof value === 'object'),
  validateOutput: (value) => Boolean(value && typeof value === 'object'),
  execute: async () => { throw new Error('computer.use is carried out by the computer agent in the browser'); },
};
