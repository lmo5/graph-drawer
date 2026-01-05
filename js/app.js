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
    setTimeout(() => {
        msgDiv.textContent = '';
        msgDiv.className = '';
    }, 5000);
}

function loadExample() {
    document.getElementById('mermaidInput').value = exampleMermaid;
    loadDiagram();
}

function loadDiagram() {
    try {
        const input = document.getElementById('mermaidInput').value;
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
        showMessage('✅ Diagram generated successfully!', 'success');
    } catch (error) {
        showMessage('❌ Error: ' + error.message, 'error');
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
                <button class="distribute-btn" onclick="distributeHorizontally('${boundary.id}')" title="Distribute components horizontally">⬌</button>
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
            const styles = componentStyles[comp.id];
            div.style.backgroundColor = styles.backgroundColor;
            div.style.color = styles.color;
            div.style.borderColor = styles.borderColor;
            div.style.borderWidth = styles.borderWidth + 'px';
            div.style.borderStyle = styles.borderStyle;
        }
        
        // Convert \n to actual newlines for descriptions
        const description = comp.desc.replace(/\\n/g, '\n');
        
        div.innerHTML = `
            <div class="component-title">${comp.title}</div>
            ${comp.tech ? `<div class="component-tech">[${comp.tech}]</div>` : ''}
            <div class="component-desc">${description}</div>
        `;
        
        div.addEventListener('mousedown', startDrag);
        canvas.appendChild(div);
    });

    updateBoundaries();
    drawConnections();
}

function startBoundaryDrag(e) {
    // Don't drag if clicking on the distribute button
    if (e.target.classList.contains('distribute-btn')) {
        return;
    }
    
    // Only drag if clicking on the boundary itself, not on a component
    if (e.target.classList.contains('component') || e.target.closest('.component')) {
        return;
    }
    
    // Don't drag if clicking on the label (except the text part)
    if (e.target.classList.contains('boundary-label') && !e.target.classList.contains('boundary')) {
        return;
    }
    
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
        if (draggingBoundary.classList) {
            draggingBoundary.classList.remove('dragging');
        }
        
        // Clean up relative position data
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
                if (draggingElement) {
                    draggingElement.classList.add('dragging');
                }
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
    if (!element) {
        return;
    }
    
    // Remove previous selection
    if (selectedComponent) {
        selectedComponent.classList.remove('selected');
    }
    
    selectedComponent = element;
    selectedComponent.classList.add('selected');
    
    // Open editor
    const editor = document.getElementById('componentEditor');
    if (!editor) {
        return;
    }
    
    editor.classList.add('active');
    
    // Get current styles
    const compId = element.id;
    const styles = componentStyles[compId] || {};
    
    const computedStyle = window.getComputedStyle(element);
    const bgColor = styles.backgroundColor || computedStyle.backgroundColor;
    const textColor = styles.color || computedStyle.color;
    const borderColor = styles.borderColor || computedStyle.borderColor;
    const borderWidth = styles.borderWidth || '3';
    const borderStyle = styles.borderStyle || 'solid';
    
    // Convert rgb to hex for color inputs
    const bgColorInput = document.getElementById('editorBgColor');
    const textColorInput = document.getElementById('editorTextColor');
    const borderColorInput = document.getElementById('editorBorderColor');
    const borderWidthInput = document.getElementById('editorBorderWidth');
    const borderStyleInput = document.getElementById('editorBorderStyle');
    
    if (bgColorInput) bgColorInput.value = rgbToHex(bgColor);
    if (textColorInput) textColorInput.value = rgbToHex(textColor);
    if (borderColorInput) borderColorInput.value = rgbToHex(borderColor);
    if (borderWidthInput) borderWidthInput.value = parseInt(borderWidth);
    if (borderStyleInput) borderStyleInput.value = borderStyle;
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
    const bgColorInput = document.getElementById('editorBgColor');
    const textColorInput = document.getElementById('editorTextColor');
    const borderColorInput = document.getElementById('editorBorderColor');
    const borderWidthInput = document.getElementById('editorBorderWidth');
    const borderStyleInput = document.getElementById('editorBorderStyle');
    
    if (!bgColorInput || !textColorInput || !borderColorInput || !borderWidthInput || !borderStyleInput) {
        return;
    }
    
    const bgColor = bgColorInput.value;
    const textColor = textColorInput.value;
    const borderColor = borderColorInput.value;
    const borderWidth = borderWidthInput.value;
    const borderStyle = borderStyleInput.value;
    
    // Apply styles
    selectedComponent.style.backgroundColor = bgColor;
    selectedComponent.style.color = textColor;
    selectedComponent.style.borderColor = borderColor;
    selectedComponent.style.borderWidth = borderWidth + 'px';
    selectedComponent.style.borderStyle = borderStyle;
    
    // Save styles
    componentStyles[compId] = {
        backgroundColor: bgColor,
        color: textColor,
        borderColor: borderColor,
        borderWidth: borderWidth,
        borderStyle: borderStyle
    };
}

function closeEditor() {
    const editor = document.getElementById('componentEditor');
    if (editor) {
        editor.classList.remove('active');
    }
    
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
    
    // Find if this component belongs to a boundary
    const compId = draggingElement.id;
    const comp = components.find(c => c.id === compId);
    
    if (comp && comp.boundary) {
        // Get the boundary element
        const boundaryEl = document.getElementById(`boundary-${comp.boundary}`);
        if (boundaryEl) {
            const compWidth = draggingElement.offsetWidth;
            const compHeight = draggingElement.offsetHeight;
            
            // Just check for collisions, don't constrain to boundary
            // The boundary will auto-adjust in updateBoundaries()
            
            // Check for collisions with other components in same boundary
            const collision = checkCollision(x, y, compWidth, compHeight, comp.boundary, compId);
            if (collision) {
                // Push away from collision
                const pushResult = resolveCollision(x, y, compWidth, compHeight, collision);
                x = pushResult.x;
                y = pushResult.y;
                constrained = true;
            }
            
            // Allow dragging anywhere within canvas
            x = Math.max(0, Math.min(x, canvasRect.width - compWidth));
            y = Math.max(0, Math.min(y, canvasRect.height - compHeight));
        }
    } else {
        // No boundary - constrain to canvas
        x = Math.max(0, Math.min(x, canvasRect.width - draggingElement.offsetWidth));
        y = Math.max(0, Math.min(y, canvasRect.height - draggingElement.offsetHeight));
    }
    
    // Visual feedback when constrained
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
    const margin = 10; // Minimum space between components
    
    // Get all components in same boundary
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
        
        // Check if rectangles overlap with margin
        if (x < sibX + sibWidth + margin &&
            x + width + margin > sibX &&
            y < sibY + sibHeight + margin &&
            y + height + margin > sibY) {
            return {
                x: sibX,
                y: sibY,
                width: sibWidth,
                height: sibHeight,
                element: siblingEl
            };
        }
    }
    
    return null;
}

function resolveCollision(x, y, width, height, collision) {
    // Calculate overlap on each side
    const overlapLeft = (collision.x + collision.width) - x;
    const overlapRight = (x + width) - collision.x;
    const overlapTop = (collision.y + collision.height) - y;
    const overlapBottom = (y + height) - collision.y;
    
    // Find minimum overlap direction
    const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);
    
    const margin = 10;
    
    // Push in direction of minimum overlap
    if (minOverlap === overlapLeft) {
        return { x: collision.x - width - margin, y };
    } else if (minOverlap === overlapRight) {
        return { x: collision.x + collision.width + margin, y };
    } else if (minOverlap === overlapTop) {
        return { x, y: collision.y - height - margin };
    } else {
        return { x, y: collision.y + collision.height + margin };
    }
}

function stopDrag() {
    if (draggingElement && draggingElement.classList) {
        draggingElement.classList.remove('dragging');
        draggingElement.classList.remove('boundary-constrained');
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
    
    let fromX = from.x;
    let fromY = from.y;
    
    if (Math.abs(dx) > Math.abs(dy)) {
        fromX = dx > 0 ? from.right : from.left;
        fromY = from.y;
    } else {
        fromX = from.x;
        fromY = dy > 0 ? from.bottom : from.top;
    }
    
    let toX = to.x;
    let toY = to.y;
    
    if (Math.abs(dx) > Math.abs(dy)) {
        toX = dx > 0 ? to.left : to.right;
        toY = to.y;
    } else {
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
        const d = `M ${points.fromX} ${points.fromY} Q ${midX} ${midY} ${points.toX} ${points.toY}`;
        path.setAttribute('d', d);
        path.setAttribute('class', 'connection-line');
        svg.appendChild(path);
        
        const label = document.createElement('div');
        label.className = 'arrow-label';
        label.innerHTML = `
            <div>${conn.label}</div>
            ${conn.tech ? `<div class="arrow-label-tech">${conn.tech}</div>` : ''}
        `;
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
            const right = left + rect.width;
            const bottom = top + rect.height;
            
            minX = Math.min(minX, left);
            minY = Math.min(minY, top);
            maxX = Math.max(maxX, right);
            maxY = Math.max(maxY, bottom);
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
    if (canvas.style.backgroundImage) {
        canvas.style.backgroundImage = '';
    } else {
        canvas.style.backgroundImage = 'repeating-linear-gradient(0deg, #f0f0f0 0px, #f0f0f0 1px, transparent 1px, transparent 50px), repeating-linear-gradient(90deg, #f0f0f0 0px, #f0f0f0 1px, transparent 1px, transparent 50px)';
    }
}

function resizeCanvas(direction) {
    const canvas = document.getElementById('canvas');
    const currentHeight = canvas.offsetHeight;
    const currentWidth = canvas.offsetWidth;
    
    if (direction === 'larger') {
        canvas.style.height = (currentHeight + 200) + 'px';
        showMessage('✅ Canvas height increased', 'success');
    } else if (direction === 'smaller') {
        const newHeight = Math.max(600, currentHeight - 200);
        canvas.style.height = newHeight + 'px';
        showMessage('✅ Canvas height decreased', 'success');
    } else if (direction === 'wider') {
        canvas.style.width = (currentWidth + 300) + 'px';
        showMessage('✅ Canvas width increased', 'success');
    } else if (direction === 'narrower') {
        const newWidth = Math.max(1200, currentWidth - 300);
        canvas.style.width = newWidth + 'px';
        showMessage('✅ Canvas width decreased', 'success');
    }
}

function toggleInputPanel() {
    const mainLayout = document.getElementById('mainLayout');
    const toggleBtn = document.querySelector('.toggle-panel-btn');
    
    if (mainLayout.classList.contains('collapsed')) {
        mainLayout.classList.remove('collapsed');
        toggleBtn.textContent = '◀️';
        toggleBtn.title = 'Hide Input Panel';
    } else {
        mainLayout.classList.add('collapsed');
        toggleBtn.textContent = '▶️';
        toggleBtn.title = 'Show Input Panel';
    }
}

function distributeHorizontally(boundaryId) {
    // Get all components in this boundary
    const boundaryComps = components.filter(c => c.boundary === boundaryId);
    
    if (boundaryComps.length === 0) {
        showMessage('⚠️ No components in this boundary', 'error');
        return;
    }
    
    if (boundaryComps.length === 1) {
        showMessage('ℹ️ Only one component in this boundary', 'error');
        return;
    }
    
    // Get boundary element to find its position
    const boundaryEl = document.getElementById(`boundary-${boundaryId}`);
    const boundaryRect = boundaryEl.getBoundingClientRect();
    const canvasRect = document.getElementById('canvas').getBoundingClientRect();
    
    const boundaryLeft = boundaryRect.left - canvasRect.left;
    const boundaryTop = boundaryRect.top - canvasRect.top;
    const boundaryWidth = boundaryRect.width;
    
    // Calculate spacing
    const padding = 50; // Space from boundary edges
    const availableWidth = boundaryWidth - (2 * padding);
    const spacing = availableWidth / (boundaryComps.length - 1);
    
    // Calculate Y position (center vertically in boundary)
    const boundaryHeight = boundaryRect.height;
    const centerY = boundaryTop + boundaryHeight / 2;
    
    // Sort components by current X position to maintain order
    boundaryComps.sort((a, b) => {
        const elA = document.getElementById(a.id);
        const elB = document.getElementById(b.id);
        return parseFloat(elA.style.left) - parseFloat(elB.style.left);
    });
    
    // Distribute components
    boundaryComps.forEach((comp, index) => {
        const el = document.getElementById(comp.id);
        const compWidth = el.offsetWidth;
        const compHeight = el.offsetHeight;
        
        let x, y;
        
        if (boundaryComps.length === 1) {
            // Center single component
            x = boundaryLeft + (boundaryWidth - compWidth) / 2;
        } else {
            // Distribute multiple components
            x = boundaryLeft + padding + (index * spacing) - (compWidth / 2);
        }
        
        // Center vertically
        y = centerY - (compHeight / 2);
        
        // Apply positions with smooth transition
        el.style.transition = 'all 0.4s ease-out';
        el.style.left = Math.max(boundaryLeft + 20, x) + 'px';
        el.style.top = Math.max(boundaryTop + 60, y) + 'px';
        
        // Remove transition after animation
        setTimeout(() => {
            el.style.transition = '';
        }, 400);
    });
    
    // Update boundary and connections after animation
    setTimeout(() => {
        updateBoundaries();
        drawConnections();
    }, 50);
    
    showMessage(`✅ ${boundaryComps.length} components distributed horizontally`, 'success');
}

async function exportPNG() {
    try {
        const canvas = document.getElementById('canvas');
        const htmlCanvas = await html2canvas(canvas, {
            backgroundColor: '#ffffff',
            scale: 2,
            logging: false
        });
        
        const link = document.createElement('a');
        link.download = 'c4-diagram.png';
        link.href = htmlCanvas.toDataURL('image/png');
        link.click();
        
        showMessage('✅ PNG exported successfully!', 'success');
    } catch (error) {
        showMessage('❌ Export failed: ' + error.message, 'error');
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
            <polygon points="0 0, 10 3, 0 6" fill="#333"/>
        </marker>
    </defs>
    <rect width="100%" height="100%" fill="white"/>
    <text x="${canvasWidth/2}" y="40" text-anchor="middle" font-size="20" font-weight="bold" fill="#333">${escapeXml(diagramTitle)}</text>
`;
        
        // Add boundaries first
        boundaries.forEach(boundary => {
            const boundaryEl = document.getElementById(`boundary-${boundary.id}`);
            if (!boundaryEl) return;
            
            const rect = boundaryEl.getBoundingClientRect();
            const canvasRect = canvas.getBoundingClientRect();
            const x = rect.left - canvasRect.left + canvas.scrollLeft;
            const y = rect.top - canvasRect.top + canvas.scrollTop;
            
            svgFull += `    <rect x="${x}" y="${y}" width="${rect.width}" height="${rect.height}" fill="rgba(200,200,200,0.05)" stroke="#cccccc" stroke-width="3" stroke-dasharray="10,5" rx="10"/>\n`;
            svgFull += `    <rect x="${x + 10}" y="${y + 10}" width="auto" height="auto" fill="white" stroke="#667eea" stroke-width="2" rx="6"/>\n`;
            svgFull += `    <text x="${x + 20}" y="${y + 28}" font-size="16" font-weight="bold" fill="#333">${escapeXml(boundary.label)}</text>\n`;
        });
        
        // Add connections
        const paths = document.querySelectorAll('.connection-line');
        paths.forEach(path => {
            svgFull += `    <path d="${path.getAttribute('d')}" stroke="#333" stroke-width="2" fill="none" marker-end="url(#arrowhead)"/>\n`;
        });
        
        // Add connection labels
        const labels = document.querySelectorAll('.arrow-label');
        labels.forEach(label => {
            const rect = label.getBoundingClientRect();
            const canvasRect = canvas.getBoundingClientRect();
            const x = rect.left - canvasRect.left + canvas.scrollLeft;
            const y = rect.top - canvasRect.top + canvas.scrollTop;
            
            // Add white background for label
            svgFull += `    <rect x="${x}" y="${y}" width="${rect.width}" height="${rect.height}" fill="white" stroke="#ddd" stroke-width="1" rx="4"/>\n`;
            
            // Get label text
            const labelText = label.textContent.trim();
            const lines = labelText.split('\n').filter(l => l.trim());
            
            lines.forEach((line, i) => {
                const yPos = y + 15 + (i * 14);
                const isItalic = i > 0; // Second line is tech
                svgFull += `    <text x="${x + rect.width/2}" y="${yPos}" text-anchor="middle" font-size="${isItalic ? '10' : '11'}" ${isItalic ? 'font-style="italic"' : ''} fill="${isItalic ? '#666' : '#333'}">${escapeXml(line.trim())}</text>\n`;
            });
        });
        
        // Add components with proper text rendering
        components.forEach(comp => {
            const el = document.getElementById(comp.id);
            if (!el) return;
            
            const rect = el.getBoundingClientRect();
            const canvasRect = canvas.getBoundingClientRect();
            const x = rect.left - canvasRect.left + canvas.scrollLeft;
            const y = rect.top - canvasRect.top + canvas.scrollTop;
            
            // Get colors from custom styles or defaults
            const styles = componentStyles[comp.id];
            const computedStyle = window.getComputedStyle(el);
            
            let bgColor, borderColor, textColor, borderWidth, borderStyle;
            
            if (styles) {
                bgColor = styles.backgroundColor;
                borderColor = styles.borderColor;
                textColor = styles.color;
                borderWidth = styles.borderWidth || '3';
                borderStyle = styles.borderStyle || 'solid';
            } else {
                const colors = {
                    'person': '#08427b',
                    'external': '#999999',
                    'container-comp': '#438dd5',
                    'database': '#438dd5',
                    'queue': '#438dd5'
                };
                bgColor = colors[comp.type] || '#438dd5';
                borderColor = computedStyle.borderColor;
                textColor = 'white';
                borderWidth = '3';
                borderStyle = 'solid';
            }
            
            // Convert stroke style
            let strokeDasharray = '';
            if (borderStyle === 'dashed') {
                strokeDasharray = ' stroke-dasharray="10,5"';
            } else if (borderStyle === 'dotted') {
                strokeDasharray = ' stroke-dasharray="2,3"';
            } else if (borderStyle === 'double') {
                borderWidth = '6';
            }
            
            // Draw component box
            if (comp.type === 'database') {
                // Database shape with curved bottom
                svgFull += `    <rect x="${x}" y="${y}" width="${rect.width}" height="${rect.height * 0.8}" fill="${bgColor}" stroke="${borderColor}" stroke-width="${borderWidth}"${strokeDasharray} rx="8"/>\n`;
                svgFull += `    <ellipse cx="${x + rect.width/2}" cy="${y + rect.height * 0.85}" rx="${rect.width/2}" ry="${rect.height * 0.15}" fill="${bgColor}" stroke="${borderColor}" stroke-width="${borderWidth}"${strokeDasharray}/>\n`;
            } else {
                svgFull += `    <rect x="${x}" y="${y}" width="${rect.width}" height="${rect.height}" fill="${bgColor}" stroke="${borderColor}" stroke-width="${borderWidth}"${strokeDasharray} rx="8"/>\n`;
            }
            
            // Add text with proper line breaks
            let currentY = y + 25;
            
            // Title
            svgFull += `    <text x="${x + rect.width/2}" y="${currentY}" text-anchor="middle" fill="${textColor}" font-size="14" font-weight="bold">${escapeXml(comp.title)}</text>\n`;
            currentY += 15;
            
            // Tech (if exists)
            if (comp.tech) {
                svgFull += `    <text x="${x + rect.width/2}" y="${currentY}" text-anchor="middle" fill="${textColor}" font-size="11" font-style="italic" opacity="0.8">[${escapeXml(comp.tech)}]</text>\n`;
                currentY += 15;
            }
            
            // Description (handle multi-line)
            const description = comp.desc.replace(/\\n/g, '\n');
            const descLines = description.split('\n');
            
            descLines.forEach((line, i) => {
                if (line.trim()) {
                    // Wrap long lines
                    const maxChars = 30;
                    if (line.length > maxChars) {
                        const words = line.split(' ');
                        let currentLine = '';
                        
                        words.forEach(word => {
                            if ((currentLine + word).length > maxChars && currentLine) {
                                svgFull += `    <text x="${x + rect.width/2}" y="${currentY}" text-anchor="middle" fill="${textColor}" font-size="11" opacity="0.9">${escapeXml(currentLine.trim())}</text>\n`;
                                currentY += 14;
                                currentLine = word + ' ';
                            } else {
                                currentLine += word + ' ';
                            }
                        });
                        
                        if (currentLine.trim()) {
                            svgFull += `    <text x="${x + rect.width/2}" y="${currentY}" text-anchor="middle" fill="${textColor}" font-size="11" opacity="0.9">${escapeXml(currentLine.trim())}</text>\n`;
                            currentY += 14;
                        }
                    } else {
                        svgFull += `    <text x="${x + rect.width/2}" y="${currentY}" text-anchor="middle" fill="${textColor}" font-size="11" opacity="0.9">${escapeXml(line.trim())}</text>\n`;
                        currentY += 14;
                    }
                }
            });
        });
        
        svgFull += '</svg>';
        
        const blob = new Blob([svgFull], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = 'c4-diagram.svg';
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
        
        showMessage('✅ SVG exported successfully!', 'success');
    } catch (error) {
        showMessage('❌ Export failed: ' + error.message, 'error');
        console.error('SVG Export Error:', error);
    }
}

function escapeXml(text) {
    if (!text) return '';
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}