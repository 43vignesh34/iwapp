// Public surface of the policy module: every permission decision goes through here.
export {
  authorize,
  capabilitiesFor,
  type Action,
  type PersonResource,
  type PolicyActor,
  type Resource,
  type UnitResource,
} from './policy.ts';
export { assertAllowed } from './assert.ts';
