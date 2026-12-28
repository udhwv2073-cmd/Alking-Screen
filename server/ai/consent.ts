import type { AiConsentContext, AiTaskCapability } from './types.ts';

export class ConsentRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConsentRequiredError';
  }
}

export function assertCloudConsent(
  capability: AiTaskCapability,
  consent: AiConsentContext | undefined,
  requiresCloudConsent: boolean,
): void {
  if (!requiresCloudConsent) return;
  if (!consent || consent.cloudProcessingApproved !== true) {
    throw new ConsentRequiredError(
      `Explicit user consent is required before sending media or text to a cloud provider for "${capability}".`,
    );
  }
  if (consent.scope && consent.scope.length > 0 && !consent.scope.includes(capability)) {
    throw new ConsentRequiredError(
      `Cloud processing consent does not include capability "${capability}".`,
    );
  }
}
