import assert from 'node:assert/strict';
import test from 'node:test';
import { boneRole, RIGGED_KINDS, RIGGED_MOVES } from './rigged.js';

test('the same bone is known under each way of naming it', () => {
  for (const [role, names] of [
    ['hips', ['pelvis', 'Bip01 Pelvis', 'mixamorigHips', 'J_Bip_C_Hips', 'Hips']],
    ['Larm', ['upperarm_l', 'Bip01_L_UpperArm', 'mixamorigLeftArm', 'J_Bip_L_UpperArm', 'LeftArm']],
    ['Rshin', ['calf_r', 'Bip01 R Calf', 'mixamorigRightLeg', 'J_Bip_R_LowerLeg']],
    ['Lindex2', ['index_02_l', 'Bip01 L Finger11', 'mixamorigLeftHandIndex2', 'J_Bip_L_Index2']],
    ['spine2', ['spine_03', 'Bip01 Spine2', 'mixamorigSpine2', 'J_Bip_C_UpperChest']],
    ['', ['index_04_leaf_l', 'head_leaf', 'Bip01 HeadNub', 'Hair_03']],
  ] as [string, string[]][]) for (const name of names) assert.equal(boneRole(name), role, name);
});

test('every creature has movements to make', () => {
  for (const [kind, [, family]] of Object.entries(RIGGED_KINDS as Record<string, [string, string]>)) assert.ok((RIGGED_MOVES as Record<string, string>)[family]?.split(' ').some((m) => m.startsWith('idle')), kind);
});
