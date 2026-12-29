import type { EngineEvent, GitState } from '../../engine/types';

export interface EventAnimationProps {
  animationId: number;
  events: EngineEvent[];
  fromState: GitState;
  toState: GitState;
  slowMo: boolean;
}
