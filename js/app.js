let components = [];
let connections = [];
let boundaries = [];
let diagramTitle = '';
let draggingElement = null;
let draggingBoundary = null;
let offsetX = 0;
let offsetY = 0;
let initialPositions = [];
let boundaryPositions = {};
let selectedComponent = null;
let componentStyles = {};
let isSketchMode = false;

const exampleMermaid = `C4Container
title "Container Diagram for LOC (Facilities Locator) System"

Person(user, "User / Client", "Consumer of the API")

System_Ext(phenix_api, "Phenix API", "Source of Truth for\nFacilities & Pickup Points")
System_Ext(carto_api, "Carto API", "Geolocation &\nService Coverage")
System_Ext(ldap_api, "LDAP Service", "Authentication Provider\nfor API Tokens")

System_Boundary(k8s, "Kubernetes Cluster") {
    Container(ingress, "Ingress Controller", "Nginx", "Routes external\nHTTP/HTTPS traffic")
    Container(loc_app, "loc-code-spr", "Java 17 / Spring Boot", "Core Microservice\nHolds data in-memory")
    ContainerDb(pvc_data, "Phenix Data Storage", "PVC (Azure File)", "Stores downloaded\nCSV/JSON cache")
    ContainerDb(azure_blob, "Azure Blob Storage", "Azure Storage", "Persists Categories\nLimits blobs")
    ContainerQueue(kafka, "Kafka Hub", "Apache Kafka", "Topics:\nCategory Limits updates")
}

Rel_D(user, ingress, "Searches Facilities", "HTTPS")
Rel_D(ingress, loc_app, "Forwards API requests", "HTTP")

Rel_R(loc_app, phenix_api, "Bulk Sync / Live Fetch", "REST")
Rel_R(loc_app, carto_api, "Geolocation Query", "REST")
Rel_L(loc_app, ldap_api, "Auth Token Generation", "REST")

Rel_D(loc_app, pvc_data, "Reads Cache Files", "File I/O")
Rel_D(loc_app, azure_blob, "Updates Limits", "REST")
Rel_D(kafka, loc_app, "Consumes Updates", "Kafka Protocol")`;

function showMessage(message, type = 'error') {
    const msgDiv = document.getElementById('message');
    msgDiv.className = type;
    msgDiv.textContent = message;
    msgDiv.classList.add('active');
    setTimeout(() => {
        msgDiv.classList.remove('active');
    }, 5000);
}

function loadExample() {
    document.getElementById('mermaidInput').value = exampleMermaid;
    loadDiagram();
}

function loadDiagram() {
    try {
        const input = document.getElementById('mermaidInput').value;
        
        if (typeof parseMermaid !== 'function') {
            throw new Error('Parser not loaded properly.');
        }

        const parsed = parseMermaid(input);
        
        if (parsed.comps.length === 0) {
            throw new Error('No components found. Check your Mermaid syntax.');
        }
        
        components = autoLayoutComponents(parsed.comps, parsed.bounds, parsed.conns);
        connections = parsed.conns;
        boundaries = parsed.bounds;
        diagramTitle = parsed.title;
        
        // Save initial positions
        initialPositions = components.map(c => ({ id: c.id, x: c.x, y: c.y }));
        
        document.getElementById('diagram-title').textContent = diagramTitle;
        
        initComponents();
        showMessage('Diagram generated successfully!', 'success');
    } catch (error) {
        showMessage('Error: ' + error.message, 'error');
        console.error(error);
    }
}

function initComponents() {
    const canvas = document.getElementById('canvas');
    
    // Clear existing
    canvas.querySelectorAll('.component, .boundary, .arrow-label').forEach(el => el.remove());
    
    // Add boundaries
    boundaries.forEach(boundary => {
        const div = document.createElement('div');
        div.className = 'boundary';
        div.id = `boundary-${boundary.id}`;
        div.innerHTML = `
            <div class="boundary-label">
                <span class="boundary-label-text">${boundary.label}</span>
                <button class="distribute-btn" onclick="distributeHorizontally('${boundary.id}')" title="Distribute components horizontally">
                    <svg class="icon" style="width:14px;height:14px;"><use href="#icon-move-horizontal"/></svg>
                </button>
            </div>
        `;
        
        // Make boundaries draggable
        div.addEventListener('mousedown', startBoundaryDrag);
        
        canvas.appendChild(div);
    });
    
    // Add components
    components.forEach(comp => {
        const div = document.createElement('div');
        div.className = `component ${comp.type}`;
        div.id = comp.id;
        div.style.left = comp.x + 'px';
        div.style.top = comp.y + 'px';
        
        // Apply saved custom styles if any
        if (componentStyles[comp.id]) {
            applyComponentStyles(div, componentStyles[comp.id]);
        }
        
        // Convert \n to actual newlines for descriptions
        const description = comp.desc.replace(/\\n/g, '\n');
        
        div.innerHTML = `
            <div class="component-title">${comp.title}</div>
            ${comp.tech ? `<div class="component-tech">[${comp.tech}]</div>` : ''}
            <div class="component-desc">${description}</div>
        `;

        // Add fill pattern overlay if needed (for sketch mode)
        if (componentStyles[comp.id] && componentStyles[comp.id].fillStyle && 
            componentStyles[comp.id].fillStyle !== 'solid' && 
            componentStyles[comp.id].fillStyle !== 'none') {
            const overlay = document.createElement('div');
            overlay.className = `fill-pattern-overlay fill-${componentStyles[comp.id].fillStyle}`;
            overlay.style.color = componentStyles[comp.id].color;
            div.appendChild(overlay);
        }
        
        div.addEventListener('mousedown', startDrag);
        canvas.appendChild(div);
    });

    updateBoundaries();
    drawConnections();
}

function applyComponentStyles(element, styles) {
    element.style.backgroundColor = styles.backgroundColor;
    element.style.color = styles.color;
    element.style.borderColor = styles.borderColor;
    element.style.borderWidth = styles.borderWidth + 'px';
    element.style.borderStyle = styles.borderStyle;

    // Handle fill style transparency
    if (styles.fillStyle === 'none') {
        element.style.backgroundColor = 'transparent';
    } else if (styles.fillStyle && styles.fillStyle !== 'solid') {
        // Pattern fills use background color
        element.style.backgroundColor = styles.backgroundColor;
    }
}

function startBoundaryDrag(e) {
    if (e.target.closest('.distribute-btn')) return;
    if (e.target.classList.contains('component') || e.target.closest('.component')) return;
    if (e.target.closest('.boundary-label') && !e.target.classList.contains('boundary')) return;
    
    draggingBoundary = e.currentTarget;
    draggingBoundary.classList.add('dragging');
    
    const rect = draggingBoundary.getBoundingClientRect();
    const canvasRect = document.getElementById('canvas').getBoundingClientRect();
    
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    
    // Get all components in this boundary
    const boundaryId = draggingBoundary.id.replace('boundary-', '');
    const boundaryComps = components.filter(c => c.boundary === boundaryId);
    
    // Store initial positions relative to boundary
    boundaryComps.forEach(comp => {
        const el = document.getElementById(comp.id);
        const compRect = el.getBoundingClientRect();
        comp._relX = compRect.left - rect.left;
        comp._relY = compRect.top - rect.top;
    });
    
    document.addEventListener('mousemove', dragBoundary);
    document.addEventListener('mouseup', stopBoundaryDrag);
    
    e.stopPropagation();
    e.preventDefault();
}

function dragBoundary(e) {
    if (!draggingBoundary) return;
    
    const canvasRect = document.getElementById('canvas').getBoundingClientRect();
    let x = e.clientX - canvasRect.left - offsetX;
    let y = e.clientY - canvasRect.top - offsetY;
    
    x = Math.max(0, Math.min(x, canvasRect.width - draggingBoundary.offsetWidth));
    y = Math.max(0, Math.min(y, canvasRect.height - draggingBoundary.offsetHeight));
    
    draggingBoundary.style.left = x + 'px';
    draggingBoundary.style.top = y + 'px';
    
    // Move all components in this boundary
    const boundaryId = draggingBoundary.id.replace('boundary-', '');
    const boundaryComps = components.filter(c => c.boundary === boundaryId);
    
    boundaryComps.forEach(comp => {
        const el = document.getElementById(comp.id);
        if (el && comp._relX !== undefined) {
            el.style.left = (x + comp._relX) + 'px';
            el.style.top = (y + comp._relY) + 'px';
        }
    });
    
    drawConnections();
}

function stopBoundaryDrag() {
    if (draggingBoundary) {
        draggingBoundary.classList.remove('dragging');
        
        const boundaryId = draggingBoundary.id ? draggingBoundary.id.replace('boundary-', '') : null;
        if (boundaryId) {
            const boundaryComps = components.filter(c => c.boundary === boundaryId);
            boundaryComps.forEach(comp => {
                delete comp._relX;
                delete comp._relY;
            });
        }
        
        draggingBoundary = null;
    }
    document.removeEventListener('mousemove', dragBoundary);
    document.removeEventListener('mouseup', stopBoundaryDrag);
}

function startDrag(e) {
    if (!e.currentTarget) return;
    
    draggingElement = e.currentTarget;
    
    const startX = e.clientX;
    const startY = e.clientY;
    let hasMoved = false;
    
    const rect = draggingElement.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    
    const onMouseMove = (moveE) => {
        if (!hasMoved) {
            const dx = Math.abs(moveE.clientX - startX);
            const dy = Math.abs(moveE.clientY - startY);
            if (dx > 5 || dy > 5) {
                hasMoved = true;
                draggingElement.classList.add('dragging');
            }
        }
        
        if (hasMoved) {
            drag(moveE);
        }
    };
    
    const onMouseUp = (upE) => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        
        // If didn't move much, it's a selection click
        if (!hasMoved && draggingElement) {
            selectComponent(draggingElement);
        }
        
        stopDrag();
    };
    
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    
    e.preventDefault();
}

function selectComponent(element) {
    if (!element) return;
    
    if (selectedComponent) {
        selectedComponent.classList.remove('selected');
    }
    
    selectedComponent = element;
    selectedComponent.classList.add('selected');
    
    const editor = document.getElementById('componentEditor');
    if (!editor) return;
    
    editor.classList.add('active');
    
    const compId = element.id;
    const styles = componentStyles[compId] || {};
    const computedStyle = window.getComputedStyle(element);
    
    const bgColor = styles.backgroundColor || computedStyle.backgroundColor;
    const textColor = styles.color || computedStyle.color;
    const borderColor = styles.borderColor || computedStyle.borderColor;
    const borderWidth = styles.borderWidth || '2';
    const borderStyle = styles.borderStyle || 'solid';
    const fillStyle = styles.fillStyle || 'solid';
    
    setInputValue('editorBgColor', rgbToHex(bgColor));
    setInputValue('editorTextColor', rgbToHex(textColor));
    setInputValue('editorBorderColor', rgbToHex(borderColor));
    setInputValue('editorBorderWidth', parseInt(borderWidth));
    setInputValue('editorBorderStyle', borderStyle);
    setInputValue('editorFillStyle', fillStyle);
}

function setInputValue(id, value) {
    const el = document.getElementById(id);
    if (el) el.value = value;
}

function rgbToHex(rgb) {
    if (rgb.startsWith('#')) return rgb;
    const values = rgb.match(/\d+/g);
    if (!values) return '#000000';
    const hex = values.map(x => {
        const h = parseInt(x).toString(16);
        return h.length === 1 ? '0' + h : h;
    }).join('');
    return '#' + hex;
}

function updateComponentStyle() {
    if (!selectedComponent) return;
    
    const compId = selectedComponent.id;
    const bgColor = document.getElementById('editorBgColor').value;
    const textColor = document.getElementById('editorTextColor').value;
    const borderColor = document.getElementById('editorBorderColor').value;
    const borderWidth = document.getElementById('editorBorderWidth').value;
    const borderStyle = document.getElementById('editorBorderStyle').value;
    const fillStyle = document.getElementById('editorFillStyle').value;
    
    // Apply styles directly
    selectedComponent.style.backgroundColor = (fillStyle === 'none') ? 'transparent' : bgColor;
    selectedComponent.style.color = textColor;
    selectedComponent.style.borderColor = borderColor;
    selectedComponent.style.borderWidth = borderWidth + 'px';
    selectedComponent.style.borderStyle = borderStyle;
    
    // Handle Fill Patterns (Overlay)
    let existingOverlay = selectedComponent.querySelector('.fill-pattern-overlay');
    
    if (fillStyle === 'solid' || fillStyle === 'none') {
        if (existingOverlay) existingOverlay.remove();
    } else {
        if (!existingOverlay) {
            existingOverlay = document.createElement('div');
            selectedComponent.appendChild(existingOverlay);
        }
        existingOverlay.className = `fill-pattern-overlay fill-${fillStyle}`;
        existingOverlay.style.color = textColor;
    }
    
    // Save styles
    componentStyles[compId] = {
        backgroundColor: bgColor,
        color: textColor,
        borderColor: borderColor,
        borderWidth: borderWidth,
        borderStyle: borderStyle,
        fillStyle: fillStyle
    };
}

function closeEditor() {
    const editor = document.getElementById('componentEditor');
    if (editor) editor.classList.remove('active');
    
    if (selectedComponent) {
        selectedComponent.classList.remove('selected');
        selectedComponent = null;
    }
}

function drag(e) {
    if (!draggingElement) return;
    
    const canvasRect = document.getElementById('canvas').getBoundingClientRect();
    let x = e.clientX - canvasRect.left - offsetX;
    let y = e.clientY - canvasRect.top - offsetY;
    
    let constrained = false;
    
    const compId = draggingElement.id;
    const comp = components.find(c => c.id === compId);
    
    if (comp && comp.boundary) {
        const boundaryEl = document.getElementById(`boundary-${comp.boundary}`);
        if (boundaryEl) {
            const compWidth = draggingElement.offsetWidth;
            const compHeight = draggingElement.offsetHeight;
            
            const collision = checkCollision(x, y, compWidth, compHeight, comp.boundary, compId);
            if (collision) {
                const pushResult = resolveCollision(x, y, compWidth, compHeight, collision);
                x = pushResult.x;
                y = pushResult.y;
                constrained = true;
            }
            
            x = Math.max(0, Math.min(x, canvasRect.width - compWidth));
            y = Math.max(0, Math.min(y, canvasRect.height - compHeight));
        }
    } else {
        x = Math.max(0, Math.min(x, canvasRect.width - draggingElement.offsetWidth));
        y = Math.max(0, Math.min(y, canvasRect.height - draggingElement.offsetHeight));
    }
    
    if (constrained) {
        draggingElement.classList.add('boundary-constrained');
    } else {
        draggingElement.classList.remove('boundary-constrained');
    }
    
    draggingElement.style.left = x + 'px';
    draggingElement.style.top = y + 'px';
    
    drawConnections();
    updateBoundaries();
}

function checkCollision(x, y, width, height, boundary, excludeId) {
    const margin = 10;
    const siblings = components.filter(c => c.boundary === boundary && c.id !== excludeId);
    
    for (let sibling of siblings) {
        const siblingEl = document.getElementById(sibling.id);
        if (!siblingEl) continue;
        
        const sibRect = siblingEl.getBoundingClientRect();
        const canvasRect = document.getElementById('canvas').getBoundingClientRect();
        
        const sibX = sibRect.left - canvasRect.left;
        const sibY = sibRect.top - canvasRect.top;
        const sibWidth = sibRect.width;
        const sibHeight = sibRect.height;
        
        if (x < sibX + sibWidth + margin &&
            x + width + margin > sibX &&
            y < sibY + sibHeight + margin &&
            y + height + margin > sibY) {
            return { x: sibX, y: sibY, width: sibWidth, height: sibHeight, element: siblingEl };
        }
    }
    return null;
}

function resolveCollision(x, y, width, height, collision) {
    const overlapLeft = (collision.x + collision.width) - x;
    const overlapRight = (x + width) - collision.x;
    const overlapTop = (collision.y + collision.height) - y;
    const overlapBottom = (y + height) - collision.y;
    
    const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);
    const margin = 10;
    
    if (minOverlap === overlapLeft) return { x: collision.x - width - margin, y };
    if (minOverlap === overlapRight) return { x: collision.x + collision.width + margin, y };
    if (minOverlap === overlapTop) return { x, y: collision.y - height - margin };
    return { x, y: collision.y + collision.height + margin };
}

function stopDrag() {
    if (draggingElement) {
        draggingElement.classList.remove('dragging', 'boundary-constrained');
    }
    draggingElement = null;
}

function getComponentCenter(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    
    const rect = el.getBoundingClientRect();
    const canvasRect = document.getElementById('canvas').getBoundingClientRect();
    
    return {
        x: rect.left - canvasRect.left + rect.width / 2,
        y: rect.top - canvasRect.top + rect.height / 2,
        width: rect.width,
        height: rect.height,
        left: rect.left - canvasRect.left,
        top: rect.top - canvasRect.top,
        right: rect.right - canvasRect.left,
        bottom: rect.bottom - canvasRect.top
    };
}

function getEdgePoint(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    
    let fromX, fromY, toX, toY;
    
    if (Math.abs(dx) > Math.abs(dy)) {
        fromX = dx > 0 ? from.right : from.left;
        fromY = from.y;
        toX = dx > 0 ? to.left : to.right;
        toY = to.y;
    } else {
        fromX = from.x;
        fromY = dy > 0 ? from.bottom : from.top;
        toX = to.x;
        toY = dy > 0 ? to.top : to.bottom;
    }
    
    return { fromX, fromY, toX, toY };
}

function drawConnections() {
    const svg = document.getElementById('connections');
    svg.innerHTML = '<defs><marker id="arrowhead" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto"><polygon points="0 0, 10 3, 0 6" /></marker></defs>';
    
    document.querySelectorAll('.arrow-label').forEach(el => el.remove());
    
    connections.forEach(conn => {
        const from = getComponentCenter(conn.from);
        const to = getComponentCenter(conn.to);
        if (!from || !to) return;
        
        const points = getEdgePoint(from, to);
        const midX = (points.fromX + points.toX) / 2;
        const midY = (points.fromY + points.toY) / 2;
        
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', `M ${points.fromX} ${points.fromY} Q ${midX} ${midY} ${points.toX} ${points.toY}`);
        path.setAttribute('class', 'connection-line');
        svg.appendChild(path);
        
        const label = document.createElement('div');
        label.className = 'arrow-label';
        label.innerHTML = `<div>${conn.label}</div>${conn.tech ? `<div class="arrow-label-tech">${conn.tech}</div>` : ''}`;
        label.style.position = 'absolute';
        label.style.left = (midX - 50) + 'px';
        label.style.top = (midY - 20) + 'px';
        
        document.getElementById('canvas').appendChild(label);
    });
}

function updateBoundaries() {
    boundaries.forEach(boundary => {
        const boundaryEl = document.getElementById(`boundary-${boundary.id}`);
        if (!boundaryEl) return;
        
        const boundaryComponents = components.filter(c => c.boundary === boundary.id);
        if (boundaryComponents.length === 0) return;
        
        let minX = Infinity, minY = Infinity, maxX = 0, maxY = 0;
        
        boundaryComponents.forEach(comp => {
            const el = document.getElementById(comp.id);
            if (!el) return;
            
            const rect = el.getBoundingClientRect();
            const canvasRect = document.getElementById('canvas').getBoundingClientRect();
            
            const left = rect.left - canvasRect.left;
            const top = rect.top - canvasRect.top;
            
            minX = Math.min(minX, left);
            minY = Math.min(minY, top);
            maxX = Math.max(maxX, left + rect.width);
            maxY = Math.max(maxY, top + rect.height);
        });
        
        const padding = 30;
        boundaryEl.style.left = (minX - padding) + 'px';
        boundaryEl.style.top = (minY - padding) + 'px';
        boundaryEl.style.width = (maxX - minX + padding * 2) + 'px';
        boundaryEl.style.height = (maxY - minY + padding * 2) + 'px';
    });
}

function resetPositions() {
    if (initialPositions.length === 0) return;
    initialPositions.forEach(pos => {
        const el = document.getElementById(pos.id);
        if (el) {
            el.style.left = pos.x + 'px';
            el.style.top = pos.y + 'px';
        }
    });
    updateBoundaries();
    drawConnections();
}

function autoLayout() {
    components = autoLayoutComponents(components, boundaries, connections);
    components.forEach(comp => {
        const el = document.getElementById(comp.id);
        if (el) {
            el.style.left = comp.x + 'px';
            el.style.top = comp.y + 'px';
        }
    });
    updateBoundaries();
    drawConnections();
}

function toggleGrid() {
    const canvas = document.getElementById('canvas');
    canvas.style.backgroundImage = canvas.style.backgroundImage ? '' : 'repeating-linear-gradient(0deg, #f0f0f0 0px, #f0f0f0 1px, transparent 1px, transparent 50px), repeating-linear-gradient(90deg, #f0f0f0 0px, #f0f0f0 1px, transparent 1px, transparent 50px)';
}

function resizeCanvas(direction) {
    const canvas = document.getElementById('canvas');
    const currentHeight = canvas.offsetHeight;
    const currentWidth = canvas.offsetWidth;
    
    if (direction === 'larger') canvas.style.height = (currentHeight + 200) + 'px';
    else if (direction === 'smaller') canvas.style.height = Math.max(600, currentHeight - 200) + 'px';
    else if (direction === 'wider') canvas.style.width = (currentWidth + 300) + 'px';
    else if (direction === 'narrower') canvas.style.width = Math.max(1200, currentWidth - 300) + 'px';
}

function toggleInputPanel() {
    const mainLayout = document.getElementById('mainLayout');
    const toggleBtn = document.querySelector('.toggle-panel-btn');
    
    if (mainLayout.classList.contains('collapsed')) {
        mainLayout.classList.remove('collapsed');
        toggleBtn.innerHTML = '<svg class="icon"><use href="#icon-chevron-left"/></svg>';
        toggleBtn.title = 'Hide Input Panel';
    } else {
        mainLayout.classList.add('collapsed');
        toggleBtn.innerHTML = '<svg class="icon"><use href="#icon-chevron-right"/></svg>';
        toggleBtn.title = 'Show Input Panel';
    }
}

function distributeHorizontally(boundaryId) {
    const boundaryComps = components.filter(c => c.boundary === boundaryId);
    if (boundaryComps.length <= 1) return;
    
    const boundaryEl = document.getElementById(`boundary-${boundaryId}`);
    const boundaryRect = boundaryEl.getBoundingClientRect();
    const canvasRect = document.getElementById('canvas').getBoundingClientRect();
    const boundaryLeft = boundaryRect.left - canvasRect.left;
    const boundaryTop = boundaryRect.top - canvasRect.top;
    
    const padding = 50;
    const availableWidth = boundaryRect.width - (2 * padding);
    const spacing = availableWidth / (boundaryComps.length - 1);
    const centerY = boundaryTop + boundaryRect.height / 2;
    
    boundaryComps.sort((a, b) => {
        const elA = document.getElementById(a.id);
        const elB = document.getElementById(b.id);
        return parseFloat(elA.style.left) - parseFloat(elB.style.left);
    });
    
    boundaryComps.forEach((comp, index) => {
        const el = document.getElementById(comp.id);
        const x = boundaryLeft + padding + (index * spacing) - (el.offsetWidth / 2);
        const y = centerY - (el.offsetHeight / 2);
        
        el.style.transition = 'all 0.4s ease-out';
        el.style.left = Math.max(boundaryLeft + 20, x) + 'px';
        el.style.top = Math.max(boundaryTop + 60, y) + 'px';
        
        setTimeout(() => { el.style.transition = ''; }, 400);
    });
    
    setTimeout(() => { updateBoundaries(); drawConnections(); }, 50);
}

// --- New Feature: Theme Toggle ---
function toggleTheme() {
    isSketchMode = !isSketchMode;
    document.body.classList.toggle('sketch-mode', isSketchMode);
    
    // Toggle Fill Style visibility
    const fillGroup = document.getElementById('editorFillGroup');
    if (fillGroup) {
        fillGroup.style.display = isSketchMode ? 'block' : 'none';
    }
    
    // Refresh connections (line styles change)
    drawConnections();
}

async function exportPNG() {
    try {
        const canvas = document.getElementById('canvas');
        const htmlCanvas = await html2canvas(canvas, { backgroundColor: '#ffffff', scale: 2, logging: false });
        
        const link = document.createElement('a');
        link.download = 'c4-diagram.png';
        link.href = htmlCanvas.toDataURL('image/png');
        link.click();
        showMessage('PNG exported successfully!', 'success');
    } catch (error) {
        showMessage('Export failed: ' + error.message, 'error');
    }
}

function exportSVG() {
    try {
        const canvas = document.getElementById('canvas');
        const canvasWidth = Math.max(1400, canvas.scrollWidth);
        const canvasHeight = Math.max(1000, canvas.scrollHeight);
        
        let svgFull = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}">
    <defs>
        <marker id="arrowhead" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto">
            <polygon points="0 0, 10 3, 0 6" fill="${isSketchMode ? '#2d3748' : '#64748b'}"/>
        </marker>
    </defs>
    <rect width="100%" height="100%" fill="white"/>
    <text x="${canvasWidth/2}" y="40" text-anchor="middle" font-size="${isSketchMode ? '32' : '20'}" font-weight="bold" fill="#333" font-family="${isSketchMode ? 'Caveat, cursive' : 'sans-serif'}">${escapeXml(diagramTitle)}</text>
`;
        
        // Add boundaries
        boundaries.forEach(boundary => {
            const boundaryEl = document.getElementById(`boundary-${boundary.id}`);
            if (!boundaryEl) return;
            const rect = boundaryEl.getBoundingClientRect();
            const canvasRect = canvas.getBoundingClientRect();
            const x = rect.left - canvasRect.left + canvas.scrollLeft;
            const y = rect.top - canvasRect.top + canvas.scrollTop;
            
            svgFull += `    <rect x="${x}" y="${y}" width="${rect.width}" height="${rect.height}" fill="rgba(200,200,200,0.05)" stroke="${isSketchMode ? '#94a3b8' : '#cccccc'}" stroke-width="${isSketchMode ? '2' : '3'}" stroke-dasharray="10,5" rx="${isSketchMode ? '15' : '10'}"/>\n`;
            svgFull += `    <text x="${x + 20}" y="${y + 28}" font-size="${isSketchMode ? '20' : '16'}" font-weight="bold" fill="#333" font-family="${isSketchMode ? 'Caveat, cursive' : 'sans-serif'}">${escapeXml(boundary.label)}</text>\n`;
        });
        
        // Add connections
        document.querySelectorAll('.connection-line').forEach(path => {
            svgFull += `    <path d="${path.getAttribute('d')}" stroke="${isSketchMode ? '#2d3748' : '#333'}" stroke-width="2" fill="none" marker-end="url(#arrowhead)"/>\n`;
        });
        
        // Add components and labels (Simplified for export)
        components.forEach(comp => {
            const el = document.getElementById(comp.id);
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const canvasRect = canvas.getBoundingClientRect();
            const x = rect.left - canvasRect.left + canvas.scrollLeft;
            const y = rect.top - canvasRect.top + canvas.scrollTop;
            
            // Simplified box drawing for SVG export
            svgFull += `    <rect x="${x}" y="${y}" width="${rect.width}" height="${rect.height}" fill="#f0f9ff" stroke="#333" stroke-width="2" rx="5"/>\n`;
            svgFull += `    <text x="${x + rect.width/2}" y="${y + 30}" text-anchor="middle" font-size="14" font-family="${isSketchMode ? 'Caveat, cursive' : 'sans-serif'}">${escapeXml(comp.title)}</text>\n`;
        });
        
        svgFull += '</svg>';
        
        const blob = new Blob([svgFull], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = 'c4-diagram.svg';
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
        showMessage('SVG exported (simplified)', 'success');
    } catch (error) {
        showMessage('Export failed: ' + error.message, 'error');
    }
}

function escapeXml(text) {
    if (!text) return '';
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
