// Live tuning of String mode (spec 010, decision 13), as `tuningSignals.ts`
// does it for the runway. The override being there is the panel being open.
import { computed, signal, type ReadonlySignal } from '@preact/signals-react';
import { type FlowParamKey, type FlowParams, STRING_MODE } from './flowParams';

const _override = signal<FlowParams | null>(null);
// Both change far less often than the override, which a slider replaces with
// every step. The view subscribes to these and does not render per step.
const _isOpen = computed(() => _override.value !== null);
const _echoTime = computed(() => (_override.value ?? STRING_MODE).echoTime);

export const signals = {
  override: _override as ReadonlySignal<FlowParams | null>,
  isOpen: _isOpen,
  echoTime: _echoTime,
};

/** For the render loop, which asks before every frame. */
export function getFlowTuning(): FlowParams | null {
  return _override.value;
}

export function toggleFlowTuning(): void {
  _override.value = _override.value ? null : { ...STRING_MODE };
}

export function closeFlowTuning(): void {
  _override.value = null;
}

export function setFlowTuningValue(key: FlowParamKey, value: number): void {
  if (!_override.value) return;
  _override.value = { ..._override.value, [key]: value };
}
