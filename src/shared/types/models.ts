export interface Model {
  id: string;
  name: string;
  input_types: string[];
  output_types: string[];
  has_access: boolean;
}

export interface Provider {
  id: string;
  name: string;
  models: Model[];
}

export interface ModelsResponse {
  chat: Provider[];
  image: Provider[];
  video: Provider[];
}

export interface ModelInfo {
  id: string;
  name: string;
  provider: string;
  inputTypes: string[];
  outputTypes: string[];
  hasAccess: boolean;
  // category: string; // chat, image, video, etc.
}
