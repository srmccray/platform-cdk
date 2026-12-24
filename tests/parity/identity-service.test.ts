import { describe, it } from "node:test";
import { buildIdentityServiceStack } from "../support/consumers";
import { assertConsumerParity } from "./shared";

describe("identity-service parity", () => {
  it("IdentityServiceStack reproduces every logical ID, property and output from public exports", () => {
    assertConsumerParity(buildIdentityServiceStack, "IdentityServiceStack", "identity");
  });
});
