import { API_BASE_URL } from '../config/api';
import { ModelsResponse, ModelInfo } from '../types/models';

export class ModelsService {
  static async getModels(): Promise<ModelsResponse> {
    try {
      const response = await fetch(`${API_BASE_URL}/v1/user/models`, {
        credentials: 'include',
      });
      
      if (!response.ok) {
        throw new Error(`Failed to fetch models: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error fetching models:', error);
      throw error;
    }
  }

  static async getFlattenedModels(): Promise<ModelInfo[]> {
    const response = await this.getModels();
    
    const flattened: ModelInfo[] = [];
    
    // Helper function to process providers and their models
    const processProviders = (providers: typeof response.chat) => {
      providers.forEach(provider => {
        provider.models.forEach(model => {
          flattened.push({
            id: model.id,
            name: model.name,
            provider: provider.name,
            inputTypes: model.input_types,
            outputTypes: model.output_types,
            hasAccess: model.has_access
          });
        });
      });
    };
    
    // Process all categories
    processProviders(response.chat);
    processProviders(response.image);
    processProviders(response.video);
    
    return flattened;
  }

  static async getChatModels(): Promise<ModelInfo[]> {
    const response = await this.getModels();
    
    const flattened: ModelInfo[] = [];
    
    // Process only chat models
    response.chat.forEach(provider => {
      provider.models.forEach(model => {
        flattened.push({
          id: model.id,
          name: model.name,
          provider: provider.name,
          inputTypes: model.input_types,
          outputTypes: model.output_types,
          hasAccess: model.has_access
        });
      });
    });
    
    return flattened;
  }

  static async getImageModels(): Promise<ModelInfo[]> {
    const response = await this.getModels();
    
    const flattened: ModelInfo[] = [];
    
    // Process only image models
    response.image.forEach(provider => {
      provider.models.forEach(model => {
        flattened.push({
          id: model.id,
          name: model.name,
          provider: provider.name,
          inputTypes: model.input_types,
          outputTypes: model.output_types,
          hasAccess: model.has_access
        });
      });
    });
    
    return flattened;
  }

}
