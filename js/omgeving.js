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

// Waar de app opent. Zonder AI-sleutel kan je niet scannen, maar wel bladeren:
// dan de collectie (bijvoorbeeld na het importeren van een bestand).
export function startScherm({ sleutel, artifact }) {
  return sleutel || artifact ? 'kast' : 'collectie';
}

// Na het laden: zonder sleutel en zonder platen eerst naar de instellingen om te
// beginnen, maar alleen als je nog op het startscherm staat.
export function naHetLaden({ sleutel, artifact, aantal, scherm }) {
  return !sleutel && !artifact && aantal === 0 && scherm === 'collectie' ? 'instellingen' : null;
}
