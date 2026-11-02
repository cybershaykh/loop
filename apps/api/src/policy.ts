/**
 * Policy selection for the API.
 *
 * The rules live in `@loop/domain` (`limitsFromEnv`) so the CLI demo and the API
 * cannot disagree about what the cap is. This module only wires the process
 * environment to them, and is separate so tests can pass an explicit env.
 */
import { limitsFromEnv, type LimitsSelection } from '@loop/domain';

export type PolicySelection = LimitsSelection;

export function selectPolicy(env: NodeJS.ProcessEnv = process.env): PolicySelection {
  return limitsFromEnv(env);
}
