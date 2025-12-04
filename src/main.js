// ============================================
// CANVASKIT - MASTER-CHILD SYNC SYSTEM v2.0
// One master (1080x1080) syncs to child canvases on demand
// ============================================

figma.showUI(__html__, { width: 420, height: 600, themeColors: true });

// Plugin state
var canvasKit = {
  masterCanvas: null,
  childCanvases: [],
  isActive: false,
  containerFrame: null
};

// Format definitions - master is always 1080x1080
var FORMAT_DEFINITIONS = {
  'master': { width: 1080, height: 1080, name: 'Master Canvas' },
  'instagram-story': { width: 1080, height: 1920, name: 'Instagram Story' },
  'instagram-post': { width: 1080, height: 1350, name: 'Instagram Post' },
  'facebook-post': { width: 1200, height: 630, name: 'Facebook Post' },
  'linkedin-post': { width: 1200, height: 627, name: 'LinkedIn Post' },
  'twitter-post': { width: 1200, height: 675, name: 'Twitter Post' },
  'youtube-thumbnail': { width: 1280, height: 720, name: 'YouTube Thumbnail' },
  'presentation-slide': { width: 1920, height: 1080, name: 'Presentation Slide' }
};

// Message handling
figma.ui.onmessage = async function(message) {
  try {
    switch (message.type) {
      case 'create-canvas-group':
        await handleCreateCanvasGroup(message.data);
        break;
      case 'sync-canvases':
        await handleSyncCanvases();
        break;
      case 'optimize-instagram-story':
        await handleInstagramStoryOptimization(message.data);
        break;
      default:
        console.warn('Unknown message type:', message.type);
    }
  } catch (error) {
    console.error('CanvasKit Error:', error);
    sendMessage('error', { message: error.message });
  }
};

// Create canvas group with master + child canvases
async function handleCreateCanvasGroup(data) {
  var selectedFormats = data.selectedFormats || [];
  
  if (selectedFormats.length === 0) {
    throw new Error('Please select at least one format');
  }
  
  // Always include master canvas
  var allFormats = ['master'].concat(selectedFormats);
  
  sendMessage('progress-update', { progress: 10, message: 'Creating canvas group...' });

  // Create main container frame
  var containerFrame = figma.createFrame();
  containerFrame.name = 'CanvasKit Campaign';
  canvasKit.containerFrame = containerFrame;
  
  // Position in viewport
  var viewport = figma.viewport.center;
  containerFrame.x = viewport.x - 600;
  containerFrame.y = viewport.y - 400;
  
  var canvases = [];
  var totalWidth = 0;
  var maxHeight = 0;
  var spacing = 100;

  // Calculate total dimensions
  for (var i = 0; i < allFormats.length; i++) {
    var formatDef = FORMAT_DEFINITIONS[allFormats[i]];
    if (formatDef) {
      totalWidth += formatDef.width + (i > 0 ? spacing : 0);
      maxHeight = Math.max(maxHeight, formatDef.height);
    }
  }

  // Size container to fit all canvases with padding
  containerFrame.resize(totalWidth + 100, maxHeight + 100);
  containerFrame.fills = [{ type: 'SOLID', color: { r: 0.95, g: 0.95, b: 0.95 } }];

  var currentX = 50;
  var currentY = 50;

  // Reset state
  canvasKit.masterCanvas = null;
  canvasKit.childCanvases = [];

  // Create canvases
  for (var j = 0; j < allFormats.length; j++) {
    var formatKey = allFormats[j];
    var formatDef = FORMAT_DEFINITIONS[formatKey];
    
    if (!formatDef) continue;

    sendMessage('progress-update', {
      progress: 20 + (j / allFormats.length) * 70,
      message: 'Creating ' + formatDef.name + '...'
    });

    var canvasFrame = figma.createFrame();
    canvasFrame.name = formatDef.name;
    canvasFrame.resize(formatDef.width, formatDef.height);
    canvasFrame.x = currentX;
    canvasFrame.y = currentY;
    
    // Different styling for master vs children
    if (formatKey === 'master') {
      canvasFrame.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }]; // White
      canvasFrame.strokes = [{ type: 'SOLID', color: { r: 0.4, g: 0.4, b: 1 } }]; // Blue border
      canvasFrame.strokeWeight = 3;
    } else {
      canvasFrame.fills = [{ type: 'SOLID', color: { r: 0.98, g: 0.98, b: 0.98 } }]; // Light gray
      canvasFrame.strokes = [{ type: 'SOLID', color: { r: 0.8, g: 0.8, b: 0.8 } }]; // Gray border
      canvasFrame.strokeWeight = 1;
    }
    
    containerFrame.appendChild(canvasFrame);
    
    var canvasData = {
      key: formatKey,
      frame: canvasFrame,
      definition: formatDef
    };
    
    // Store master and children separately
    if (formatKey === 'master') {
      canvasKit.masterCanvas = canvasData;
    } else {
      canvasKit.childCanvases.push(canvasData);
    }
    
    canvases.push(canvasData);
    currentX += formatDef.width + spacing;
  }

  canvasKit.isActive = true;

  // Add title text above container
  var titleText = figma.createText();
  await figma.loadFontAsync({ family: "Inter", style: "Bold" });
  titleText.fontName = { family: "Inter", style: "Bold" };
  titleText.fontSize = 24;
  titleText.characters = "CanvasKit Campaign";
  titleText.x = containerFrame.x;
  titleText.y = containerFrame.y - 40;
  titleText.fills = [{ type: 'SOLID', color: { r: 0.2, g: 0.2, b: 0.2 } }];

  sendMessage('canvas-group-created', {
    masterCanvas: {
      frameId: canvasKit.masterCanvas.frame.id,
      name: canvasKit.masterCanvas.frame.name
    },
    childCanvases: canvasKit.childCanvases.map(function(c) {
      return {
        key: c.key,
        frameId: c.frame.id,
        name: c.frame.name,
        width: c.definition.width,
        height: c.definition.height
      };
    })
  });
}

// Manual sync from master to all child canvases
async function handleSyncCanvases() {
  if (!canvasKit.masterCanvas || canvasKit.childCanvases.length === 0) {
    throw new Error('No canvas group found. Create canvas group first.');
  }

  sendMessage('sync-progress', { message: 'Analyzing master canvas...' });

  try {
    // Get all elements from master canvas
    var masterElements = await getMasterElements();
    
    if (masterElements.length === 0) {
      sendMessage('sync-complete', { 
        message: 'Master canvas is empty - nothing to sync',
        elementCount: 0,
        canvasCount: canvasKit.childCanvases.length
      });
      return;
    }

    sendMessage('sync-progress', { message: 'Syncing to child canvases...' });

    // Sync to each child canvas
    for (var i = 0; i < canvasKit.childCanvases.length; i++) {
      var childCanvas = canvasKit.childCanvases[i];
      sendMessage('sync-progress', { 
        message: 'Syncing to ' + childCanvas.definition.name + '...' 
      });
      
      await syncMasterToChild(masterElements, childCanvas);
    }

    sendMessage('sync-complete', { 
      message: 'Successfully synced master to all child canvases',
      elementCount: masterElements.length,
      canvasCount: canvasKit.childCanvases.length
    });

  } catch (error) {
    throw new Error('Sync failed: ' + error.message);
  }
}

// Get all elements from master canvas
async function getMasterElements() {
  var elements = [];
  
  if (!canvasKit.masterCanvas.frame.children) return elements;
  
  for (var i = 0; i < canvasKit.masterCanvas.frame.children.length; i++) {
    var child = canvasKit.masterCanvas.frame.children[i];
    
    var elementData = {
      node: child,
      relativeX: child.x / canvasKit.masterCanvas.frame.width,
      relativeY: child.y / canvasKit.masterCanvas.frame.height,
      relativeWidth: child.width / canvasKit.masterCanvas.frame.width,
      relativeHeight: child.height / canvasKit.masterCanvas.frame.height
    };
    
    elements.push(elementData);
  }
  
  return elements;
}

// Sync master elements to a specific child canvas
async function syncMasterToChild(masterElements, childCanvas) {
  // First, copy master canvas background properties
  await copyMasterBackground(childCanvas);
  
  // Clear existing elements in child canvas
  if (childCanvas.frame.children) {
    var childrenToRemove = [];
    for (var i = 0; i < childCanvas.frame.children.length; i++) {
      childrenToRemove.push(childCanvas.frame.children[i]);
    }
    
    for (var j = 0; j < childrenToRemove.length; j++) {
      try {
        childrenToRemove[j].remove();
      } catch (error) {
        console.warn('Could not remove child element:', error);
      }
    }
  }
  
  // Create scaled copies of master elements
  for (var k = 0; k < masterElements.length; k++) {
    await createChildElement(masterElements[k], childCanvas);
  }
}

// Copy background and styling from master to child canvas
async function copyMasterBackground(childCanvas) {
  try {
    var masterFrame = canvasKit.masterCanvas.frame;
    var childFrame = childCanvas.frame;
    
    // Copy fills (background)
    if (masterFrame.fills && masterFrame.fills.length > 0) {
      childFrame.fills = JSON.parse(JSON.stringify(masterFrame.fills));
    }
    
    // Copy effects if any
    if (masterFrame.effects && masterFrame.effects.length > 0) {
      childFrame.effects = JSON.parse(JSON.stringify(masterFrame.effects));
    }
    
    // Don't copy strokes as child canvases have their own border styling
    
  } catch (error) {
    console.warn('Could not copy master background:', error);
  }
}

// Create a scaled copy of master element in child canvas
async function createChildElement(masterElementData, childCanvas) {
  var sourceNode = masterElementData.node;
  
  try {
    // Load fonts if it's text
    if (sourceNode.type === 'TEXT') {
      await ensureFontsLoaded(sourceNode);
    }
    
    // Clone the element
    var clone = sourceNode.clone();
    childCanvas.frame.appendChild(clone);
    
    // Calculate scaling factors
    var masterWidth = canvasKit.masterCanvas.definition.width;
    var masterHeight = canvasKit.masterCanvas.definition.height;
    var childWidth = childCanvas.definition.width;
    var childHeight = childCanvas.definition.height;
    
    // Calculate scale factors
    var scaleX = childWidth / masterWidth;
    var scaleY = childHeight / masterHeight;
    
    // Use proportional positioning (no scaling applied to position)
    var newX = masterElementData.relativeX * childWidth;
    var newY = masterElementData.relativeY * childHeight;
    
    // For sizing: use appropriate scale factor while maintaining aspect ratios
    var originalWidth = sourceNode.width;
    var originalHeight = sourceNode.height;
    var originalAspectRatio = originalWidth / originalHeight;
    
    // Calculate new dimensions maintaining aspect ratio
    var newWidth, newHeight;
    
    // Use the scale factor that fits the content better in the new canvas
    if (scaleX > scaleY) {
      // Canvas is relatively wider - use Y scale and maintain aspect ratio
      newHeight = originalHeight * scaleY;
      newWidth = newHeight * originalAspectRatio;
    } else {
      // Canvas is relatively taller - use X scale and maintain aspect ratio  
      newWidth = originalWidth * scaleX;
      newHeight = newWidth / originalAspectRatio;
    }
    
    // Set position
    clone.x = newX;
    clone.y = newY;
    
    // Handle different element types while preserving aspect ratios
    if (clone.type === 'TEXT') {
      await ensureFontsLoaded(clone);
      
      try {
        // Scale font size using the appropriate scale factor
        if (typeof sourceNode.fontSize === 'number') {
          var fontScale = Math.min(scaleX, scaleY); // Conservative font scaling
          var newFontSize = Math.max(6, Math.round(sourceNode.fontSize * fontScale));
          
          if (clone.fontSize !== figma.mixed) {
            clone.fontSize = newFontSize;
          } else {
            clone.setRangeFontSize(0, clone.characters.length, newFontSize);
          }
        }
        
        // For fixed-size text boxes, resize maintaining aspect ratio
        if (clone.textAutoResize === 'NONE') {
          clone.resize(newWidth, newHeight);
        }
      } catch (error) {
        console.warn('Could not handle text scaling:', error);
      }
    } else {
      // For all other elements: resize maintaining aspect ratio
      try {
        clone.resize(newWidth, newHeight);
      } catch (error) {
        console.warn('Could not resize element, trying rescale:', error);
        // Fallback: use rescale with better scale factor
        try {
          var rescaleAmount = Math.max(scaleX, scaleY); // Use larger scale for better space usage
          clone.rescale(rescaleAmount);
        } catch (rescaleError) {
          console.warn('Could not rescale element:', rescaleError);
        }
      }
    }
    
  } catch (error) {
    console.error('Error creating child element:', error);
  }
}

// Ensure fonts are loaded for text elements
async function ensureFontsLoaded(textNode) {
  if (textNode.type !== 'TEXT') return;
  
  var fallbackFonts = [
    { family: "Inter", style: "Regular" },
    { family: "Roboto", style: "Regular" },
    { family: "Arial", style: "Regular" },
    { family: "Helvetica", style: "Regular" }
  ];
  
  try {
    if (textNode.hasMissingFont) {
      console.warn('Text node has missing fonts, will attempt fallback...');
      await loadFallbackFont(textNode, fallbackFonts);
      return;
    }
    
    // Handle different font scenarios
    if (textNode.fontName && typeof textNode.fontName === 'object' && textNode.fontName.family) {
      // Single font - try to load it
      try {
        await figma.loadFontAsync(textNode.fontName);
      } catch (fontError) {
        console.warn('Could not load font:', textNode.fontName, 'trying fallback...');
        await loadFallbackFont(textNode, fallbackFonts);
      }
    } else if (textNode.fontName === figma.mixed) {
      // Mixed fonts - load all unique fonts in the text
      var fontNames = textNode.getRangeAllFontNames(0, textNode.characters.length);
      var loadedFonts = [];
      
      for (var i = 0; i < fontNames.length; i++) {
        try {
          await figma.loadFontAsync(fontNames[i]);
          loadedFonts.push(fontNames[i]);
        } catch (fontError) {
          console.warn('Could not load font:', fontNames[i], fontError);
          // Use fallback for this range
          var fallbackFont = await loadFallbackFont(null, fallbackFonts);
          if (fallbackFont) {
            loadedFonts.push(fallbackFont);
          }
        }
      }
    } else {
      // Unknown font state - use fallback
      await loadFallbackFont(textNode, fallbackFonts);
    }
  } catch (error) {
    console.warn('Font loading failed completely, using fallback:', error);
    await loadFallbackFont(textNode, fallbackFonts);
  }
}

// Load fallback font and apply it to text node
async function loadFallbackFont(textNode, fallbackFonts) {
  for (var i = 0; i < fallbackFonts.length; i++) {
    try {
      await figma.loadFontAsync(fallbackFonts[i]);
      
      // Apply fallback font to text node if provided
      if (textNode) {
        textNode.fontName = fallbackFonts[i];
      }
      
      console.log('Successfully loaded fallback font:', fallbackFonts[i]);
      return fallbackFonts[i];
    } catch (fallbackError) {
      console.warn('Fallback font failed:', fallbackFonts[i], fallbackError);
      continue;
    }
  }
  
  console.error('All fallback fonts failed to load');
  return null;
}

// Instagram Story optimization
async function handleInstagramStoryOptimization(data) {
  var canvasId = data.canvasId;
  
  // Find the Instagram Story canvas
  var instagramCanvas = canvasKit.childCanvases.find(function(canvas) {
    return canvas.frame.id === canvasId;
  });
  
  if (!instagramCanvas) {
    throw new Error('Instagram Story canvas not found');
  }

  sendMessage('optimization-progress', { message: 'Optimizing Instagram Story layout...' });

  try {
    var optimizedElements = 0;
    var storyFrame = instagramCanvas.frame;
    var canvasHeight = storyFrame.height;
    var canvasWidth = storyFrame.width;
    
    // Define optimization parameters
    var moveUpPercentage = 0.15; // Move content up by 15%
    var fontSizeIncrease = 1.1; // Increase font size by 10%
    var thumbSafeZone = canvasHeight * 0.2; // Bottom 20% is thumb zone
    var moveUpAmount = canvasHeight * moveUpPercentage;

    if (!storyFrame.children || storyFrame.children.length === 0) {
      sendMessage('optimization-complete', { 
        message: 'Instagram Story canvas is empty - nothing to optimize',
        elementCount: 0
      });
      return;
    }

    // Apply optimizations to each element
    for (var i = 0; i < storyFrame.children.length; i++) {
      var element = storyFrame.children[i];
      
      try {
        // Move element up by specified percentage
        var newY = Math.max(20, element.y - moveUpAmount); // Minimum 20px from top
        element.y = newY;

        // If element is text, increase font size
        if (element.type === 'TEXT') {
          await ensureFontsLoaded(element);
          
          if (typeof element.fontSize === 'number') {
            var newFontSize = Math.round(element.fontSize * fontSizeIncrease);
            element.fontSize = newFontSize;
          } else if (element.fontSize === figma.mixed) {
            // Handle mixed font sizes
            var currentSizes = element.getRangeAllFontSizes(0, element.characters.length);
            for (var j = 0; j < currentSizes.length; j++) {
              var increasedSize = Math.round(currentSizes[j] * fontSizeIncrease);
              element.setRangeFontSize(j, j + 1, increasedSize);
            }
          }
        }

        // Ensure element doesn't go into thumb-safe zone at bottom
        if (element.y + element.height > canvasHeight - thumbSafeZone) {
          var maxY = canvasHeight - thumbSafeZone - element.height - 10; // 10px margin
          element.y = Math.max(20, maxY);
        }

        optimizedElements++;
      } catch (elementError) {
        console.warn('Could not optimize element:', elementError);
      }
    }

    sendMessage('optimization-complete', {
      message: 'Instagram Story optimized for mobile viewing!',
      elementCount: optimizedElements,
      optimizations: [
        'Moved content up ' + (moveUpPercentage * 100) + '%',
        'Increased text sizes by ' + ((fontSizeIncrease - 1) * 100) + '%',
        'Ensured thumb-safe positioning'
      ]
    });

  } catch (error) {
    throw new Error('Instagram Story optimization failed: ' + error.message);
  }
}

// Send message to UI
function sendMessage(type, data) {
  if (!data) data = {};
  figma.ui.postMessage({ type: type, data: data });
}

// Initialize
console.log('CanvasKit Master-Child System v3.0 loaded');
console.log('Master canvas: 1080x1080, Child formats available:', Object.keys(FORMAT_DEFINITIONS).length - 1);