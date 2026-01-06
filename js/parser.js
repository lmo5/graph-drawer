function parseMermaid(input) {
    // First, normalize the input: join lines that are part of multi-line strings
    let normalized = input;
    
    let title = '';
    const comps = [];
    const conns = [];
    const bounds = [];
    let currentBoundary = null;
    let boundaryDepth = 0;

    // Split but keep track of multi-line strings
    const lines = [];
    let currentLine = '';
    let inString = false;
    let stringChar = '';
    
    for (let i = 0; i < normalized.length; i++) {
        const char = normalized[i];
        const prevChar = i > 0 ? normalized[i-1] : '';
        
        if ((char === '"' || char === "'") && prevChar !== '\\') {
            if (!inString) {
                inString = true;
                stringChar = char;
            } else if (char === stringChar) {
                inString = false;
                stringChar = '';
            }
        }
        
        if (char === '\n') {
            if (inString) {
                currentLine += ' '; // Replace newline with space inside strings
            } else {
                if (currentLine.trim()) {
                    lines.push(currentLine.trim());
                }
                currentLine = '';
            }
        } else {
            currentLine += char;
        }
    }
    if (currentLine.trim()) {
        lines.push(currentLine.trim());
    }

    for (let line of lines) {
        if (!line || line.startsWith('%%')) continue;
        
        // Title
        if (line.includes('title')) {
            title = line.match(/title\s+["']?(.+?)["']?$/)?.[1] || line.replace(/^title\s+/, '').replace(/^["']|["']$/g, '');
            continue;
        }

        // Person
        const personMatch = line.match(/Person\((\w+),\s*["']([^"']+)["'],\s*["']([^"']+)["']\)/);
        if (personMatch) {
            comps.push({
                id: personMatch[1],
                type: 'person',
                title: personMatch[2],
                tech: '',
                desc: personMatch[3],
                boundary: currentBoundary
            });
            continue;
        }

        // System_Ext
        const extMatch = line.match(/System_Ext\((\w+),\s*["']([^"']+)["'],\s*["']([^"']+)["']\)/);
        if (extMatch) {
            comps.push({
                id: extMatch[1],
                type: 'external',
                title: extMatch[2],
                tech: '',
                desc: extMatch[3],
                boundary: currentBoundary
            });
            continue;
        }

        // Container
        const containerMatch = line.match(/Container\((\w+),\s*["']([^"']+)["'],\s*["']([^"']+)["'],\s*["']([^"']+)["']\)/);
        if (containerMatch) {
            comps.push({
                id: containerMatch[1],
                type: 'container-comp',
                title: containerMatch[2],
                tech: containerMatch[3],
                desc: containerMatch[4],
                boundary: currentBoundary
            });
            continue;
        }

        // ContainerDb
        const dbMatch = line.match(/ContainerDb\((\w+),\s*["']([^"']+)["'],\s*["']([^"']+)["'],\s*["']([^"']+)["']\)/);
        if (dbMatch) {
            comps.push({
                id: dbMatch[1],
                type: 'database',
                title: dbMatch[2],
                tech: dbMatch[3],
                desc: dbMatch[4],
                boundary: currentBoundary
            });
            continue;
        }

        // ContainerQueue
        const queueMatch = line.match(/ContainerQueue\((\w+),\s*["']([^"']+)["'],\s*["']([^"']+)["'],\s*["']([^"']+)["']\)/);
        if (queueMatch) {
            comps.push({
                id: queueMatch[1],
                type: 'queue',
                title: queueMatch[2],
                tech: queueMatch[3],
                desc: queueMatch[4],
                boundary: currentBoundary
            });
            continue;
        }

        // System_Boundary
        const boundaryMatch = line.match(/System_Boundary\((\w+),\s*["']([^"']+)["']\)\s*\{?/);
        if (boundaryMatch) {
            currentBoundary = boundaryMatch[1];
            bounds.push({
                id: boundaryMatch[1],
                label: boundaryMatch[2]
            });
            boundaryDepth++;
            continue;
        }

        // Closing boundary
        if (line === '}') {
            boundaryDepth--;
            if (boundaryDepth === 0) {
                currentBoundary = null;
            }
            continue;
        }

        // Relations
        const relMatch = line.match(/Rel(?:_([UDLR]))?\((\w+),\s*(\w+),\s*["']([^"']+)["'](?:,\s*["']([^"']+)["'])?\)/);
        if (relMatch) {
            conns.push({
                direction: relMatch[1] || null,
                from: relMatch[2],
                to: relMatch[3],
                label: relMatch[4],
                tech: relMatch[5] || ''
            });
            continue;
        }
    }

    return { title, comps, conns, bounds };
}

function autoLayoutComponents(comps, bounds, conns) {
    const canvasWidth = 1400;
    const margin = 50;
    const boundarySpacing = 80; // Space between boundaries
    
    // Group components by boundary
    const groupedComps = {};
    bounds.forEach(b => {
        groupedComps[b.id] = comps.filter(c => c.boundary === b.id);
    });
    const unboundedComps = comps.filter(c => !c.boundary);
    
    let currentY = 80;
    
    // Layout unbound components first (typically external systems or user)
    if (unboundedComps.length > 0) {
        const cols = Math.min(5, Math.ceil(Math.sqrt(unboundedComps.length)));
        const spacing = 220;
        
        unboundedComps.forEach((comp, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);
            comp.x = margin + col * spacing;
            comp.y = currentY + row * 140;
        });
        
        const rows = Math.ceil(unboundedComps.length / cols);
        currentY += rows * 140 + boundarySpacing;
    }
    
    // Layout each boundary separately to avoid overlap
    bounds.forEach(boundary => {
        const boundaryComps = groupedComps[boundary.id] || [];
        if (boundaryComps.length === 0) return;
        
        const cols = Math.min(4, Math.ceil(Math.sqrt(boundaryComps.length)));
        const cellWidth = 250;
        const cellHeight = 150;
        const startX = margin + 50;
        
        boundaryComps.forEach((comp, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);
            comp.x = startX + col * cellWidth;
            comp.y = currentY + 50 + row * cellHeight; // +50 for boundary label space
        });
        
        const rows = Math.ceil(boundaryComps.length / cols);
        const boundaryHeight = rows * cellHeight + 100;
        
        // Store boundary position (if needed globally, but here we just need to return modified comps)
        // Note: boundaryPositions is global in the original file, but we can just calculate positions
        
        // Move to next boundary position
        currentY += boundaryHeight + boundarySpacing;
    });
    
    return comps;
}
