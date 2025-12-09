/* ---------------------------------------------------------------------------------------------
 *  AI Tools Module Entry Point
 *  Exports all tool-related functionality
 *-------------------------------------------------------------------------------------------- */

// Types
// Tool implementations - import to register
import './impl/updateSlideContent'
import './impl/getSlideContent'
import './impl/insertSlide'
import './impl/getProjectInfo'
import './impl/searchSlides'

export { GetProjectInfoTool } from './impl/getProjectInfo'

export { GetSlideContentTool } from './impl/getSlideContent'

export { InsertSlideTool } from './impl/insertSlide'

export { SearchSlidesTool } from './impl/searchSlides'
// Re-export tool classes for direct use if needed
export { UpdateSlideContentTool } from './impl/updateSlideContent'
// Registry
export { defineToolDefinition, RegisterTool, ToolRegistry } from './registry'
// Service
export { getToolService, ToolService } from './service'
export * from './types'
