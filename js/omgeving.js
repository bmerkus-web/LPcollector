// Waar draait de app: als gewone website, of als Claude-artifact?
// Het buildscript (tools/build-artifact.mjs) zet in de artifactversie LP_ARTIFACT aan.

export function alsArtifact() {
  return globalThis.LP_ARTIFACT === true;
}

// Een mogelijkheid van de artifact-omgeving (sample, db, user); null als die er niet is.
export async function capaciteit(naam) {
  try {
    return (await globalThis.claude?.use?.(naam)) ?? null;
  } catch {
    return null;
  }
}
