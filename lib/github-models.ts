import { createGitHubModels } from "@github/models";

export function createModelsClient(accessToken: string) {
  return createGitHubModels({
    apiKey: accessToken,
  });
}
