declare global {
  namespace NodeJS {
    interface ProcessEnv {
      SIM_ENGINE_HASH?: string;
    }
  }
}

export function readBakedEngineHash(): string | undefined {
  // Bun's `--define` replaces this expression with the baked value; a computed key reads the real
  // environment
  return process.env.SIM_ENGINE_HASH;
}
