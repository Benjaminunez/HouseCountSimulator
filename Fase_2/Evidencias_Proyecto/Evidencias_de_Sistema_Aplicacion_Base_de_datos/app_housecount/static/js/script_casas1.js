// --- CONTROLADOR GLOBAL DE MENSAJES (MODAL PERSONALIZADO) ---
const DialogoUI = {
    elementos: function() {
        return {
            overlay: document.getElementById('modal-personalizado-overlay'),
            titulo: document.getElementById('modal-ui-titulo'),
            mensaje: document.getElementById('modal-ui-mensaje'),
            input: document.getElementById('modal-ui-input'),
            btnAceptar: document.getElementById('modal-ui-btn-aceptar'),
            btnCancelar: document.getElementById('modal-ui-btn-cancelar')
        };
    },
    mostrar: function({ tipo, titulo, mensaje, placeholder = '', esTextoLargo = false }) {
        return new Promise((resolve) => {
            const el = this.elementos();
            if (!el.overlay) {
                console.error("No se encontró el modal en el HTML");
                resolve(null);
                return;
            }
            
            el.titulo.textContent = titulo;
            el.mensaje.textContent = mensaje;
            el.overlay.style.display = 'flex';

            if (tipo === 'alert') {
                el.btnCancelar.style.display = 'none';
                el.input.style.display = 'none';
            } else if (tipo === 'confirm') {
                el.btnCancelar.style.display = 'block';
                el.input.style.display = 'none';
            } else if (tipo === 'prompt') {
                el.btnCancelar.style.display = 'block';
                el.input.style.display = 'block';
                // Ajusta la altura dinámicamente según lo que se pida
                el.input.rows = esTextoLargo ? 5 : 1; 
                el.input.style.height = esTextoLargo ? '120px' : '42px';
                el.input.value = '';
                el.input.placeholder = placeholder;
                el.input.focus();
            }

            const nuevoBtnAceptar = el.btnAceptar.cloneNode(true);
            const nuevoBtnCancelar = el.btnCancelar.cloneNode(true);
            el.btnAceptar.replaceWith(nuevoBtnAceptar);
            el.btnCancelar.replaceWith(nuevoBtnCancelar);

            const cerrar = (valor) => {
                el.overlay.style.display = 'none';
                resolve(valor);
            };

            nuevoBtnAceptar.onclick = () => {
                if (tipo === 'prompt') cerrar(el.input.value);
                else cerrar(true);
            };

            nuevoBtnCancelar.onclick = () => cerrar(false);
        });
    },
    alert: (mensaje) => DialogoUI.mostrar({ tipo: 'alert', titulo: 'Atención', mensaje }),
    confirm: (mensaje) => DialogoUI.mostrar({ tipo: 'confirm', titulo: 'Confirmar Acción', mensaje }),
    prompt: (mensaje, placeholder, esTextoLargo = false) => DialogoUI.mostrar({ tipo: 'prompt', titulo: 'Ingreso Requerido', mensaje, placeholder, esTextoLargo })
    
};


// Esperar a que el DOM cargue - EVENTO PRINCIPAL UNIFICADO
document.addEventListener('DOMContentLoaded', () => {
    // --- INICIO FIX SESIÓN BLANCA ---
    if (!sessionStorage.getItem('sesion_iniciada_hc')) {
        localStorage.removeItem('proyecto_hc_id');
        localStorage.removeItem('proyecto_hc_nombre');
        localStorage.removeItem('proyecto_hc_descripcion');
        localStorage.removeItem('proyecto_homecount');
        localStorage.removeItem('camara_homecount');
        sessionStorage.setItem('sesion_iniciada_hc', 'true');
    }
    // --- FIN FIX SESIÓN BLANCA ---

    const container = document.getElementById('canvas-3d-container');
    if (!container) return;

    // Variables de presupuesto y estado
    let materialActual = 'madera';
    let nombreActual = 'Bloque de Madera'; 
    let precioActual = 15000;
    let costoTotal = 0;
    let modoConstruccion = 'material'; 
    let categoriaActual = 'Estructura';
    let rotacionActual = 0;
    let escalaActual = 1.0; 
    let urlActual = null;          
    let texturaActual = 'concreto';
    let esModoOscuro = localStorage.getItem('modo-oscuro') === 'activado'; 
    const uiTotal = document.getElementById('total-3d');
    
    // --- NUEVO: Se añade la retención de la descripción ---
    let proyectoCargadoId = localStorage.getItem('proyecto_hc_id') || null;
    let proyectoCargadoNombre = localStorage.getItem('proyecto_hc_nombre') || "";
    let proyectoCargadoDescripcion = localStorage.getItem('proyecto_hc_descripcion') || "";

    const elNombreInit = document.getElementById('display-nombre-proyecto');
    if (elNombreInit) {
        elNombreInit.innerText = proyectoCargadoNombre !== "" ? proyectoCargadoNombre : "Nuevo Proyecto";
    }

    const texturas = {
        madera: new THREE.MeshLambertMaterial({ color: 0x8b5a2b }),
        ladrillo: new THREE.MeshLambertMaterial({ color: 0xb22222 }),
        concreto: new THREE.MeshLambertMaterial({ color: 0x7f8c8d })
    };

    let tooltip = document.getElementById('tooltip-eliminar');
    if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'tooltip-eliminar';
        tooltip.style.position = 'fixed';
        tooltip.style.display = 'none';
        tooltip.style.backgroundColor = 'rgba(231, 76, 60, 0.95)';
        tooltip.style.color = 'white';
        tooltip.style.padding = '8px 12px';
        tooltip.style.borderRadius = '6px';
        tooltip.style.fontSize = '12px';
        tooltip.style.fontWeight = 'bold';
        tooltip.style.pointerEvents = 'none';
        tooltip.style.zIndex = '10000';
        tooltip.style.boxShadow = '0px 3px 8px rgba(0,0,0,0.3)';
        document.body.appendChild(tooltip);
    }

    let tooltipCatalogo = document.getElementById('tooltip-catalogo');
    if (!tooltipCatalogo) {
        tooltipCatalogo = document.createElement('div');
        tooltipCatalogo.id = 'tooltip-catalogo';
        tooltipCatalogo.style.position = 'fixed';
        tooltipCatalogo.style.display = 'none';
        tooltipCatalogo.style.backgroundColor = '#2c3e50';
        tooltipCatalogo.style.color = 'white';
        tooltipCatalogo.style.padding = '8px 12px';
        tooltipCatalogo.style.borderRadius = '6px';
        tooltipCatalogo.style.fontSize = '13px';
        tooltipCatalogo.style.pointerEvents = 'none';
        tooltipCatalogo.style.zIndex = '10000';
        tooltipCatalogo.style.textAlign = 'center';
        tooltipCatalogo.style.boxShadow = '0px 4px 10px rgba(0,0,0,0.2)';
        tooltipCatalogo.style.transform = 'translateX(-50%)'; 
        document.body.appendChild(tooltipCatalogo);
    }

    const scene = new THREE.Scene();
    const anchoSeguro = container.clientWidth || 800;
    const altoSeguro = container.clientHeight || 600;

    const camera = new THREE.PerspectiveCamera(45, anchoSeguro / altoSeguro, 1, 10000);
    camera.position.set(500, 800, 1300);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true});
    renderer.setSize(anchoSeguro, altoSeguro);
    renderer.setClearColor(esModoOscuro ? 0x1a1a1a : 0xe0e0e0, 1); 
    container.appendChild(renderer.domElement);

    window.addEventListener('resize', () => {
        if (!container) return;
        camera.aspect = container.clientWidth / container.clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(container.clientWidth, container.clientHeight);
    });

    const controles = new THREE.OrbitControls(camera, renderer.domElement);
    controles.maxPolarAngle = Math.PI / 2;
    controles.enableDamping = true;
    controles.dampingFactor = 0.05;
    controles.enableZoom = true;
    controles.target.set(0, 0, 0);

    const ambientLight = new THREE.AmbientLight(0x808080); 
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.9);
    directionalLight.position.set(1, 1, 0.5).normalize();
    scene.add(directionalLight);

    let tamanoTerreno = 1000;
    const colorGridInicial = esModoOscuro ? 0x777777 : 0x888888;
    let gridHelper = new THREE.GridHelper(tamanoTerreno, tamanoTerreno / 50, colorGridInicial, colorGridInicial);
    scene.add(gridHelper);

    const ejesBlender = new THREE.AxesHelper(300);
    scene.add(ejesBlender);

    let geometryPlano = new THREE.PlaneGeometry(tamanoTerreno, tamanoTerreno);
    geometryPlano.rotateX(-Math.PI / 2);
    let plano = new THREE.Mesh(geometryPlano, new THREE.MeshBasicMaterial({ visible: false }));
    scene.add(plano);

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const objetosInteractuables = [plano]; 
    
    function actualizarEstadoBotones() {
        const btnGuardar = document.getElementById('btn-guardar-modelo');
        const btnGuardarCopia = document.getElementById('btn-guardar-copia');
        const hayElementos = objetosInteractuables.length > 1; 
        const esProyectoExistente = proyectoCargadoId !== null;
    
        if (btnGuardar) {
            btnGuardar.disabled = !hayElementos;
            btnGuardar.style.opacity = hayElementos ? "1" : "0.5";
            btnGuardar.style.cursor = hayElementos ? "pointer" : "not-allowed";
        }
    
        if (btnGuardarCopia) {
            const copiaValida = hayElementos && esProyectoExistente;
            btnGuardarCopia.disabled = !copiaValida;
            btnGuardarCopia.style.opacity = copiaValida ? "1" : "0.5";
            btnGuardarCopia.style.cursor = copiaValida ? "pointer" : "not-allowed";
        }
    }

    function cambiarTamanoTerreno(nuevoTamano) {
        if (nuevoTamano <= 0 || nuevoTamano === tamanoTerreno) return;
        tamanoTerreno = nuevoTamano;

        scene.remove(gridHelper);
        if (gridHelper.geometry) gridHelper.geometry.dispose();
        
        const colorGrid = esModoOscuro ? 0x777777 : 0x888888;
        gridHelper = new THREE.GridHelper(tamanoTerreno, Math.floor(tamanoTerreno / 50), colorGrid, colorGrid);
        scene.add(gridHelper);

        scene.remove(plano);
        if (plano.geometry) plano.geometry.dispose();
        geometryPlano = new THREE.PlaneGeometry(tamanoTerreno, tamanoTerreno);
        geometryPlano.rotateX(-Math.PI / 2);
        plano = new THREE.Mesh(geometryPlano, new THREE.MeshBasicMaterial({ visible: false }));
        scene.add(plano);

        objetosInteractuables[0] = plano;
    }

    const grupoCotas = new THREE.Group();
    scene.add(grupoCotas);

    // --- SISTEMA DE TECHO (TECLA T) Y SELECTOR DE PISOS (TECLAS 0, 1, 2...) ---
    const grupoTecho = new THREE.Group();
    scene.add(grupoTecho);

    let techoActivo = false;
    let pisoActivo = 0; // 0 = Todos los pisos, 1 = Piso 1, 2 = Piso 2, ...
    let totalPisosDetectados = 1;

   // Inyecta los estilos CSS del selector de pisos (escritorio + desplegable compacto móvil)
    if (!document.getElementById('estilo-selector-pisos')) {
        const stylePisos = document.createElement('style');
        stylePisos.id = 'estilo-selector-pisos';
        stylePisos.innerHTML = `
            #selector-pisos-3d {
                position: absolute;
                right: 16px;
                top: 50%;
                transform: translateY(-50%);
                display: none;
                flex-direction: column;
                align-items: flex-end;
                z-index: 115;
                user-select: none;
            }
            .btn-toggle-pisos-movil {
                display: none;
                align-items: center;
                justify-content: center;
                gap: 5px;
                height: 34px;
                padding: 0 11px;
                border-radius: 10px;
                border: 1px solid rgba(148, 163, 184, 0.45);
                background: rgba(255, 255, 255, 0.92);
                color: #1e293b;
                font-size: 11.5px;
                font-weight: 700;
                cursor: pointer;
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.14);
                backdrop-filter: blur(6px);
                -webkit-backdrop-filter: blur(6px);
                white-space: nowrap;
            }
            body.tema-oscuro .btn-toggle-pisos-movil {
                background: rgba(30, 41, 59, 0.92);
                border-color: rgba(148, 163, 184, 0.25);
                color: #f1f5f9;
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
            }
            .btn-toggle-pisos-movil.filtro-activo,
            #selector-pisos-3d.abierto .btn-toggle-pisos-movil {
                background: #e67e22;
                border-color: #d35400;
                color: #ffffff;
            }
            .lista-botones-pisos {
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 6px;
                padding: 8px 6px;
                border-radius: 14px;
                background: rgba(255, 255, 255, 0.92);
                border: 1px solid rgba(148, 163, 184, 0.45);
                box-shadow: 0 6px 18px rgba(0, 0, 0, 0.14);
                backdrop-filter: blur(6px);
                -webkit-backdrop-filter: blur(6px);
            }
            body.tema-oscuro .lista-botones-pisos {
                background: rgba(30, 41, 59, 0.92);
                border-color: rgba(148, 163, 184, 0.25);
                box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
            }
            .titulo-selector-pisos {
                font-size: 10px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.5px;
                color: #64748b;
                margin-bottom: 2px;
            }
            body.tema-oscuro .titulo-selector-pisos {
                color: #94a3b8;
            }
            .btn-piso-3d {
                min-width: 44px;
                height: 30px;
                padding: 0 8px;
                border-radius: 8px;
                border: 1px solid transparent;
                background: rgba(226, 232, 240, 0.75);
                color: #1e293b;
                font-size: 12px;
                font-weight: 700;
                cursor: pointer;
                transition: all 0.18s ease;
            }
            .btn-piso-3d:hover {
                background: rgba(230, 126, 34, 0.2);
                border-color: #e67e22;
            }
            body.tema-oscuro .btn-piso-3d {
                background: rgba(51, 65, 85, 0.85);
                color: #e2e8f0;
            }
            .btn-piso-3d.activo,
            body.tema-oscuro .btn-piso-3d.activo {
                background: #e67e22;
                color: #ffffff;
                border-color: #d35400;
                box-shadow: 0 2px 8px rgba(230, 126, 34, 0.45);
            }
            #aviso-vista-3d {
                position: absolute;
                top: 16px;
                left: 50%;
                transform: translateX(-50%);
                background: rgba(44, 62, 80, 0.92);
                color: #ffffff;
                padding: 7px 16px;
                border-radius: 18px;
                font-size: 12px;
                font-weight: bold;
                pointer-events: none;
                z-index: 260;
                opacity: 0;
                transition: opacity 0.25s ease;
                box-shadow: 0 4px 10px rgba(0, 0, 0, 0.2);
                white-space: nowrap;
            }

            /* --- PANTALLAS PEQUEÑAS: Móvil vertical, horizontal y tablets bajas --- */
            @media (max-width: 768px), (max-width: 1024px) and (orientation: landscape), (max-height: 550px) {
                #selector-pisos-3d {
                    top: 98px;
                    right: 8px;
                    transform: none;
                }
                #selector-pisos-3d.abierto {
                    z-index: 240;
                }
                .btn-toggle-pisos-movil {
                    display: inline-flex;
                }
                .lista-botones-pisos {
                    display: none;
                    margin-top: 6px;
                    padding: 6px;
                    gap: 5px;
                    border-radius: 12px;
                    max-height: 36dvh;
                    overflow-y: auto;
                    -webkit-overflow-scrolling: touch;
                }
                #selector-pisos-3d.abierto .lista-botones-pisos {
                    display: flex;
                }
                .titulo-selector-pisos {
                    display: none;
                }
                .btn-piso-3d {
                    min-width: 62px;
                    height: 28px;
                    font-size: 11.5px;
                }
                #aviso-vista-3d {
                    top: 100px;
                    font-size: 11px;
                    padding: 5px 12px;
                }
            }

            /* Ajuste fino en orientación horizontal (debajo de Costo Total) */
            @media (max-width: 1024px) and (orientation: landscape) {
                #selector-pisos-3d {
                    top: 98px;
                    right: 10px;
                }
            }
        `;
        document.head.appendChild(stylePisos);
    }

    // Inserta el selector y el aviso dentro de .seccion-3d para respetar el navbar y los paneles
    const contenedorSeccion3D = container.closest('.seccion-3d') || container.parentElement || document.body;

    let selectorPisosUI = document.getElementById('selector-pisos-3d');
    if (!selectorPisosUI) {
        selectorPisosUI = document.createElement('div');
        selectorPisosUI.id = 'selector-pisos-3d';
        contenedorSeccion3D.appendChild(selectorPisosUI);
    }

    // Cierra el desplegable móvil de capas al tocar fuera o abrir otros paneles
    const cerrarMenuPisosMovil = () => {
        if (!selectorPisosUI) return;
        selectorPisosUI.classList.remove('abierto');
        const btnToggle = selectorPisosUI.querySelector('.btn-toggle-pisos-movil');
        if (btnToggle) {
            const etiqueta = pisoActivo === 0 ? 'Capas' : `Piso ${pisoActivo}`;
            btnToggle.textContent = `🏢 ${etiqueta} ▾`;
        }
    };

    const mediaPantallaPequena = window.matchMedia('(max-width: 768px), (max-width: 1024px) and (orientation: landscape), (max-height: 550px)');

    function posicionarSelectorPisos() {                                        // Ubica el menú de capas 8px debajo del panel superior derecho
        if (!selectorPisosUI || !contenedorSeccion3D) return;

        if (!mediaPantallaPequena.matches) {                                    // En escritorio mantiene el centrado vertical de CSS
            selectorPisosUI.style.top = '';
            return;
        }

        const rectSeccion = contenedorSeccion3D.getBoundingClientRect();
        const mitadX = rectSeccion.left + (rectSeccion.width * 0.45);
        let fondoSuperiorDerecho = 0;

        // Detecta el panel que ocupa la esquina superior derecha (.panel-superior-derecho en vertical o .presupuesto-total en horizontal)
        document.querySelectorAll('.panel-superior-derecho, .presupuesto-total').forEach((panel) => {
            const rect = panel.getBoundingClientRect();
            const bordeInferior = rect.bottom - rectSeccion.top;
            if (rect.width > 0 && rect.height > 0 && rect.right > mitadX && bordeInferior < rectSeccion.height * 0.45) {
                if (bordeInferior > fondoSuperiorDerecho) {
                    fondoSuperiorDerecho = bordeInferior;
                }
            }
        });

        if (fondoSuperiorDerecho > 0) {
            selectorPisosUI.style.top = `${Math.ceil(fondoSuperiorDerecho) + 8}px`; // Deja 8px libres entre paneles
        }
    }

    window.addEventListener('resize', posicionarSelectorPisos);
    window.addEventListener('orientationchange', () => setTimeout(posicionarSelectorPisos, 150));

    document.addEventListener('click', (e) => {
        if (selectorPisosUI && !selectorPisosUI.contains(e.target)) {
            cerrarMenuPisosMovil();
        }
    });

    const btnAccionesMovilRef = document.getElementById('btn-toggle-acciones-movil');
    const btnDetallesRef = document.getElementById('btn-toggle-panel-der');
    if (btnAccionesMovilRef) btnAccionesMovilRef.addEventListener('click', cerrarMenuPisosMovil);
    if (btnDetallesRef) btnDetallesRef.addEventListener('click', cerrarMenuPisosMovil);

    let avisoVista3D = document.getElementById('aviso-vista-3d');
    if (!avisoVista3D) {
        avisoVista3D = document.createElement('div');
        avisoVista3D.id = 'aviso-vista-3d';
        contenedorSeccion3D.appendChild(avisoVista3D);
    }

    let temporizadorAvisoVista = null;
    function mostrarAvisoVista(texto) {
        if (!avisoVista3D) return;
        avisoVista3D.textContent = texto;
        avisoVista3D.style.opacity = '1';
        if (temporizadorAvisoVista) clearTimeout(temporizadorAvisoVista);
        temporizadorAvisoVista = setTimeout(() => {
            avisoVista3D.style.opacity = '0';
        }, 1600);
    }

    function esPiezaTecho(obj) {
        if (!obj || !obj.userData) return false;
        const cat = (obj.userData.categoria || '').toLowerCase();
        const nombre = (obj.userData.nombre || '').toLowerCase();
        return cat.includes('techo') || nombre.includes('techo') || nombre.includes('roof');
    }

    function limpiarGrupoTecho() {
        while (grupoTecho.children.length > 0) {
            const hijo = grupoTecho.children[0];
            hijo.traverse((node) => {
                if (node.isMesh) {
                    if (node.geometry) node.geometry.dispose();
                    if (node.material) {
                        if (Array.isArray(node.material)) node.material.forEach(m => m.dispose());
                        else node.material.dispose();
                    }
                }
            });
            grupoTecho.remove(hijo);
        }
    }

    function crearTechoDosAguas(caja) {
        const alero = 14;
        const anchoX = (caja.max.x - caja.min.x) + alero * 2;
        const largoZ = (caja.max.z - caja.min.z) + alero * 2;
        const centroX = (caja.min.x + caja.max.x) / 2;
        const centroZ = (caja.min.z + caja.max.z) / 2;
        const baseY = caja.max.y;

        const ladoCorto = Math.min(anchoX, largoZ);
        const alturaCumbrera = Math.min(65, Math.max(14, ladoCorto * 0.28));
        const espesorCornisa = 6;

        const matTecho = new THREE.MeshLambertMaterial({
            color: esModoOscuro ? 0x8e3b2e : 0xa04030,
            side: THREE.DoubleSide
        });

        const matBorde = new THREE.MeshLambertMaterial({
            color: esModoOscuro ? 0x334155 : 0xe2e8f0
        });

        const grupoEstructuraTecho = new THREE.Group();

        // Cornisa base
        const geoBase = new THREE.BoxGeometry(anchoX, espesorCornisa, largoZ);
        const meshBase = new THREE.Mesh(geoBase, matBorde);
        meshBase.position.set(centroX, baseY + espesorCornisa / 2, centroZ);
        grupoEstructuraTecho.add(meshBase);

        // Cubierta a dos aguas orientada al eje más largo
        const forma = new THREE.Shape();
        const usarEjeXComoLargo = anchoX >= largoZ;
        const anchoTriangulo = usarEjeXComoLargo ? largoZ : anchoX;
        const longitudExtrusion = usarEjeXComoLargo ? anchoX : largoZ;

        forma.moveTo(-anchoTriangulo / 2, 0);
        forma.lineTo(anchoTriangulo / 2, 0);
        forma.lineTo(0, alturaCumbrera);
        forma.closePath();

        const geoPrisma = new THREE.ExtrudeGeometry(forma, {
            depth: longitudExtrusion,
            bevelEnabled: false
        });
        geoPrisma.translate(0, 0, -longitudExtrusion / 2);

        const meshPrisma = new THREE.Mesh(geoPrisma, matTecho);
        if (usarEjeXComoLargo) {
            meshPrisma.rotation.y = Math.PI / 2;
        }
        meshPrisma.position.set(centroX, baseY + espesorCornisa, centroZ);
        grupoEstructuraTecho.add(meshPrisma);

        return grupoEstructuraTecho;
    }

    function actualizarTechoVisual() {
        limpiarGrupoTecho();
        if (objetosInteractuables.length <= 1) return;

        const mostrarTechoAhora = techoActivo && pisoActivo === 0;
        const techosManuales = [];
        const cajasMuros = [];

        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            if (!obj || !obj.userData) continue;

            if (esPiezaTecho(obj)) {
                techosManuales.push(obj);
                continue;
            }

            const tipo = (obj.userData.tipo || '').toLowerCase();
            const cat = (obj.userData.categoria || '').toLowerCase();
            const nombre = (obj.userData.nombre || '').toLowerCase();

            const esModulo = cat === 'modulo_prehecho' || tipo === 'habitacion';
            const esMuro = cat === 'estructura' || cat.includes('muro') || nombre.includes('muro') || nombre.includes('wall') || nombre.includes('pared');
            const esPiso = cat.includes('piso') || nombre.includes('piso') || nombre.includes('floor');

            if ((esMuro || esModulo) && !esPiso) {
                obj.updateMatrixWorld(true);
                cajasMuros.push(new THREE.Box3().setFromObject(obj));
            }
        }

        // Si el usuario colocó techos del catálogo, se muestran solo si el techo está activo y se ven todos los pisos
        if (techosManuales.length > 0) {
            techosManuales.forEach(obj => { obj.visible = mostrarTechoAhora; });
            return;
        }

        // Si está desactivado o filtrando un piso específico, no se dibuja el techo automático
        if (!mostrarTechoAhora || cajasMuros.length === 0) return;

        // Agrupar estructuras conectadas para techar cada construcción por separado
        const margenAgrupacion = 15;
        const estructuras = [];

        cajasMuros.forEach(box => {
            let indicesConectados = [];
            const boxExpandida = box.clone().expandByScalar(margenAgrupacion);

            for (let i = 0; i < estructuras.length; i++) {
                for (let b of estructuras[i]) {
                    if (boxExpandida.intersectsBox(b)) {
                        indicesConectados.push(i);
                        break;
                    }
                }
            }

            if (indicesConectados.length === 0) {
                estructuras.push([box]);
            } else {
                const indexPrincipal = indicesConectados[0];
                estructuras[indexPrincipal].push(box);
                for (let i = indicesConectados.length - 1; i > 0; i--) {
                    const idx = indicesConectados[i];
                    estructuras[indexPrincipal].push(...estructuras[idx]);
                    estructuras.splice(idx, 1);
                }
            }
        });

        estructuras.forEach(cajasEstructura => {
            const cajaLocal = new THREE.Box3();
            cajasEstructura.forEach(box => cajaLocal.union(box));

            if ((cajaLocal.max.y - cajaLocal.min.y) >= 20) {
                grupoTecho.add(crearTechoDosAguas(cajaLocal));
            }
        });
    }

    function obtenerAlturaPisoBase() {
        const alturasNivelBase = [];

        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            if (!obj || !obj.userData || esPiezaTecho(obj)) continue;

            const tipo = (obj.userData.tipo || '').toLowerCase();
            const cat = (obj.userData.categoria || '').toLowerCase();
            const nombre = (obj.userData.nombre || '').toLowerCase();

            const esModulo = cat === 'modulo_prehecho' || tipo === 'habitacion';
            const esMuro = cat === 'estructura' || cat.includes('muro') || nombre.includes('muro') || nombre.includes('wall') || nombre.includes('pared');
            const esPiso = cat.includes('piso') || nombre.includes('piso') || nombre.includes('floor');

            if ((esMuro || esModulo) && !esPiso) {
                obj.updateMatrixWorld(true);
                const box = new THREE.Box3().setFromObject(obj);
                const alto = box.max.y - box.min.y;
                if (box.min.y <= 15 && alto >= 35) {
                    alturasNivelBase.push(box.max.y);
                }
            }
        }

        if (alturasNivelBase.length === 0) return 50;

        // Toma la altura más frecuente de muros/módulos en planta baja (redondeada a múltiplos de 5)
        const conteo = {};
        let alturaModa = 50;
        let maxFrecuencia = 0;

        alturasNivelBase.forEach(h => {
            const redondeada = Math.round(h / 5) * 5;
            conteo[redondeada] = (conteo[redondeada] || 0) + 1;
            if (conteo[redondeada] > maxFrecuencia) {
                maxFrecuencia = conteo[redondeada];
                alturaModa = redondeada;
            }
        });

        return Math.max(45, alturaModa);
    }

    function renderizarSelectorPisos() {
        if (!selectorPisosUI) return;

        if (objetosInteractuables.length <= 1) {
            selectorPisosUI.style.display = 'none';
            selectorPisosUI.classList.remove('abierto');
            return;
        }

        const estabaAbierto = selectorPisosUI.classList.contains('abierto');
        selectorPisosUI.style.display = 'flex';
        selectorPisosUI.innerHTML = '';

        // Botón compacto visible solo en pantallas pequeñas
        const btnToggleMovil = document.createElement('button');
        btnToggleMovil.type = 'button';
        btnToggleMovil.className = `btn-toggle-pisos-movil ${pisoActivo > 0 ? 'filtro-activo' : ''}`;
        const etiquetaNivel = pisoActivo === 0 ? 'Capas' : `Piso ${pisoActivo}`;
        btnToggleMovil.textContent = `🏢 ${etiquetaNivel} ${estabaAbierto ? '▴' : '▾'}`;
        btnToggleMovil.title = 'Seleccionar piso o capa';
        btnToggleMovil.onclick = (e) => {
            e.stopPropagation();
            const abierto = selectorPisosUI.classList.toggle('abierto');
            btnToggleMovil.textContent = `🏢 ${etiquetaNivel} ${abierto ? '▴' : '▾'}`;
        };
        selectorPisosUI.appendChild(btnToggleMovil);

        // Contenedor de botones de pisos (siempre visible en escritorio, desplegable en móvil)
        const listaBotones = document.createElement('div');
        listaBotones.className = 'lista-botones-pisos';
        listaBotones.innerHTML = '<span class="titulo-selector-pisos">Pisos</span>';

        const btnTodos = document.createElement('button');
        btnTodos.type = 'button';
        btnTodos.className = `btn-piso-3d ${pisoActivo === 0 ? 'activo' : ''}`;
        btnTodos.textContent = 'Todos';
        btnTodos.title = 'Ver todos los pisos (Tecla 0)';
        btnTodos.onclick = () => {
            cerrarMenuPisosMovil();
            seleccionarPiso(0);
        };
        listaBotones.appendChild(btnTodos);

        // Orden descendente (piso más alto arriba, planta baja abajo)
        for (let p = totalPisosDetectados; p >= 1; p--) {
            const btnPiso = document.createElement('button');
            btnPiso.type = 'button';
            btnPiso.className = `btn-piso-3d ${pisoActivo === p ? 'activo' : ''}`;
            btnPiso.textContent = `P${p}`;
            btnPiso.title = `Ver hasta Piso ${p} (Tecla ${p})`;
            btnPiso.onclick = () => {
                cerrarMenuPisosMovil();
                seleccionarPiso(p);
            };
            listaBotones.appendChild(btnPiso);
        }

        selectorPisosUI.appendChild(listaBotones);
        requestAnimationFrame(posicionarSelectorPisos);
    }

    function actualizarVisibilidadPisos() {
        if (objetosInteractuables.length <= 1) {
            pisoActivo = 0;
            totalPisosDetectados = 1;
            limpiarGrupoTecho();
            renderizarSelectorPisos();
            return;
        }

        const alturaPiso = obtenerAlturaPisoBase();
        const tolerancia = 6;
        let maxPiso = 1;
        const datosObjetos = [];

        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            if (!obj) continue;

            obj.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(obj);
            const esTecho = esPiezaTecho(obj);

            if (!esTecho) {
                const pisoObj = Math.max(1, Math.floor((Math.max(0, box.min.y) + tolerancia) / alturaPiso) + 1);
                if (pisoObj > maxPiso) maxPiso = pisoObj;
            }

            datosObjetos.push({ obj, minY: box.min.y, esTecho });
        }

        totalPisosDetectados = Math.min(9, maxPiso);
        if (pisoActivo > totalPisosDetectados) {
            pisoActivo = 0;
        }

        const limiteSuperior = pisoActivo > 0 ? (pisoActivo * alturaPiso - tolerancia) : Infinity;

        datosObjetos.forEach(({ obj, minY, esTecho }) => {
            if (esTecho) {
                obj.visible = (pisoActivo === 0) ? techoActivo : false;
            } else {
                obj.visible = (pisoActivo === 0) ? true : (minY < limiteSuperior);
            }
        });

        actualizarTechoVisual();
        renderizarSelectorPisos();
    }

    function seleccionarPiso(nivel, mostrarAviso = true) {
        if (objetosInteractuables.length <= 1) return;

        if (nivel !== 0 && nivel > totalPisosDetectados) {
            if (mostrarAviso) mostrarAvisoVista(`Solo hay ${totalPisosDetectados} piso(s) construido(s)`);
            return;
        }

        pisoActivo = Math.max(0, nivel);
        restaurarResaltado();
        if (tooltip) tooltip.style.display = 'none';
        actualizarVisibilidadPisos();

        if (mostrarAviso) {
            mostrarAvisoVista(pisoActivo === 0 ? '🏢 Vista: Todos los pisos' : `🏢 Vista: Piso ${pisoActivo}`);
        }
    }
    window.seleccionarPiso = seleccionarPiso;

    function alternarTecho() {
        techoActivo = !techoActivo;
        if (techoActivo && pisoActivo !== 0) {
            pisoActivo = 0;
        }
        actualizarVisibilidadPisos();
        mostrarAvisoVista(techoActivo ? '🏠 Techo activado' : '🏠 Techo desactivado');
    }
    window.alternarTecho = alternarTecho;

    function crearTextoCota(texto, posicion, rotacionVertical = false) {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.width = 256;
        canvas.height = 128;
        
        context.font = 'Bold 28px Arial';
        context.fillStyle = esModoOscuro ? '#ffffff' : '#1e293b'; 
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(texto, 128, 64);
        
        const textura = new THREE.CanvasTexture(canvas);
        const material = new THREE.SpriteMaterial({ 
            map: textura, 
            depthTest: false,
            transparent: true 
        });
        
        const sprite = new THREE.Sprite(material);
        sprite.position.copy(posicion);
        sprite.scale.set(120, 60, 1); 
        return sprite;
    }

    function crearLineaCotaArquitectonica(p1, p2, direccionOffset, distanciaOffset, texto) {
        const colorLinea = esModoOscuro ? 0xffffff : 0x1e293b;
        const materialLinea = new THREE.LineBasicMaterial({ color: colorLinea, depthTest: false });

        const offsetVector = direccionOffset.clone().normalize().multiplyScalar(distanciaOffset);
        const cotaP1 = new THREE.Vector3().copy(p1).add(offsetVector);
        const cotaP2 = new THREE.Vector3().copy(p2).add(offsetVector);

        const gapInicio = 10; 
        const extensionFin = distanciaOffset + 15; 
        
        const ext1Inicio = new THREE.Vector3().copy(p1).add(direccionOffset.clone().normalize().multiplyScalar(gapInicio));
        const ext1Fin = new THREE.Vector3().copy(p1).add(direccionOffset.clone().normalize().multiplyScalar(extensionFin));
        
        const ext2Inicio = new THREE.Vector3().copy(p2).add(direccionOffset.clone().normalize().multiplyScalar(gapInicio));
        const ext2Fin = new THREE.Vector3().copy(p2).add(direccionOffset.clone().normalize().multiplyScalar(extensionFin));

        const puntos = [
            cotaP1, cotaP2,     
            ext1Inicio, ext1Fin, 
            ext2Inicio, ext2Fin  
        ];

        const geometria = new THREE.BufferGeometry().setFromPoints(puntos);
        const lineas = new THREE.LineSegments(geometria, materialLinea);
        lineas.renderOrder = 999;

        const medio = new THREE.Vector3().addVectors(cotaP1, cotaP2).multiplyScalar(0.5);
        medio.add(direccionOffset.clone().normalize().multiplyScalar(15));

        const spriteTexto = crearTextoCota(texto, medio);
        spriteTexto.renderOrder = 1000;

        const grupo = new THREE.Group();
        grupo.add(lineas);
        grupo.add(spriteTexto);
        return grupo;
    }

    function actualizarCotasVisuales() {
        while (grupoCotas.children.length > 0) {
            grupoCotas.remove(grupoCotas.children[0]);
        }

        if (objetosInteractuables.length <= 1) return;

        const yNivel = 1.5; 
        const offsetExterior = 20; 
        const margenAgrupacionEstructuras = 15; 
        const margenFusionMuros = 65; 
        const margenAlineacion = 15; 

        const cajas = [];
        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            if (!obj || !obj.userData) continue;

            const tipo = (obj.userData.tipo || '').toLowerCase();
            const cat = (obj.userData.categoria || '').toLowerCase();
            const nombre = (obj.userData.nombre || '').toLowerCase();

            const esModulo = cat === 'modulo_prehecho' || tipo === 'habitacion';
            const esMuro = cat === 'estructura' || cat.includes('muro') || nombre.includes('muro') || nombre.includes('wall') || nombre.includes('pared');
            const esPiso = cat.includes('piso') || nombre.includes('piso') || nombre.includes('floor');
            const esTecho = cat.includes('techo') || nombre.includes('techo') || nombre.includes('roof');

            if ((esMuro || esModulo) && !esPiso && !esTecho) {
                cajas.push(new THREE.Box3().setFromObject(obj));
            }
        }

        if (cajas.length === 0) return;

        const estructuras = [];
        cajas.forEach(box => {
            let indicesConectados = [];
            const boxExpandida = box.clone().expandByScalar(margenAgrupacionEstructuras);
            
            for (let i = 0; i < estructuras.length; i++) {
                for (let b of estructuras[i]) {
                    if (boxExpandida.intersectsBox(b)) {
                        indicesConectados.push(i);
                        break;
                    }
                }
            }

            if (indicesConectados.length === 0) {
                estructuras.push([box]);
            } else {
                const indexPrincipal = indicesConectados[0];
                estructuras[indexPrincipal].push(box);
                for (let i = indicesConectados.length - 1; i > 0; i--) {
                    const idx = indicesConectados[i];
                    estructuras[indexPrincipal].push(...estructuras[idx]);
                    estructuras.splice(idx, 1);
                }
            }
        });

        estructuras.forEach(cajasEstructura => {
            const cajaLocal = new THREE.Box3();
            cajasEstructura.forEach(box => cajaLocal.union(box));

            let segmentosX = cajasEstructura.map(b => b.clone());
            let uniendoX = true;
            while (uniendoX) {
                uniendoX = false;
                for (let i = 0; i < segmentosX.length; i++) {
                    for (let j = i + 1; j < segmentosX.length; j++) {
                        const b1 = segmentosX[i];
                        const b2 = segmentosX[j];
                        const alineadosZ = Math.abs(b1.min.z - b2.min.z) < margenAlineacion && Math.abs(b1.max.z - b2.max.z) < margenAlineacion;
                        const seTocanX = b1.max.x >= b2.min.x - margenFusionMuros && b1.min.x <= b2.max.x + margenFusionMuros;
                        if (alineadosZ && seTocanX) {
                            b1.union(b2); segmentosX.splice(j, 1); uniendoX = true; break;
                        }
                    }
                    if (uniendoX) break;
                }
            }

            let segmentosZ = cajasEstructura.map(b => b.clone());
            let uniendoZ = true;
            while (uniendoZ) {
                uniendoZ = false;
                for (let i = 0; i < segmentosZ.length; i++) {
                    for (let j = i + 1; j < segmentosZ.length; j++) {
                        const b1 = segmentosZ[i];
                        const b2 = segmentosZ[j];
                        const alineadosX = Math.abs(b1.min.x - b2.min.x) < margenAlineacion && Math.abs(b1.max.x - b2.max.x) < margenAlineacion;
                        const seTocanZ = b1.max.z >= b2.min.z - margenFusionMuros && b1.min.z <= b2.max.z + margenFusionMuros;
                        if (alineadosX && seTocanZ) {
                            b1.union(b2); segmentosZ.splice(j, 1); uniendoZ = true; break;
                        }
                    }
                    if (uniendoZ) break;
                }
            }

            segmentosX.forEach(box => {
                const anchoMundo = box.max.x - box.min.x;
                const largoMundo = box.max.z - box.min.z;
                
                if (anchoMundo >= largoMundo && anchoMundo >= 45) {
                    const esCaraFrontal = Math.abs(box.max.z - cajaLocal.max.z) < margenAlineacion;
                    const esCaraTrasera = Math.abs(box.min.z - cajaLocal.min.z) < margenAlineacion;

                    if (esCaraFrontal) {
                        const p1 = new THREE.Vector3(box.min.x, yNivel, box.max.z);
                        const p2 = new THREE.Vector3(box.max.x, yNivel, box.max.z);
                        grupoCotas.add(crearLineaCotaArquitectonica(p1, p2, new THREE.Vector3(0, 0, 1), offsetExterior, `${(anchoMundo / 50).toFixed(2)} m`));
                    }
                    if (esCaraTrasera && !esCaraFrontal) {
                        const p1 = new THREE.Vector3(box.min.x, yNivel, box.min.z);
                        const p2 = new THREE.Vector3(box.max.x, yNivel, box.min.z);
                        grupoCotas.add(crearLineaCotaArquitectonica(p1, p2, new THREE.Vector3(0, 0, -1), offsetExterior, `${(anchoMundo / 50).toFixed(2)} m`));
                    }
                }
            });

            segmentosZ.forEach(box => {
                const anchoMundo = box.max.x - box.min.x;
                const largoMundo = box.max.z - box.min.z;
                
                if (largoMundo > anchoMundo && largoMundo >= 45) {
                    const esCaraDerecha = Math.abs(box.max.x - cajaLocal.max.x) < margenAlineacion;
                    const esCaraIzquierda = Math.abs(box.min.x - cajaLocal.min.x) < margenAlineacion;

                    if (esCaraIzquierda) {
                        const p1 = new THREE.Vector3(box.min.x, yNivel, box.min.z);
                        const p2 = new THREE.Vector3(box.min.x, yNivel, box.max.z);
                        grupoCotas.add(crearLineaCotaArquitectonica(p1, p2, new THREE.Vector3(-1, 0, 0), offsetExterior, `${(largoMundo / 50).toFixed(2)} m`));
                    }
                    if (esCaraDerecha && !esCaraIzquierda) {
                        const p1 = new THREE.Vector3(box.max.x, yNivel, box.min.z);
                        const p2 = new THREE.Vector3(box.max.x, yNivel, box.max.z);
                        grupoCotas.add(crearLineaCotaArquitectonica(p1, p2, new THREE.Vector3(1, 0, 0), offsetExterior, `${(largoMundo / 50).toFixed(2)} m`));
                    }
                }
            });

            const altoMundo = cajaLocal.max.y - cajaLocal.min.y;
            if (altoMundo >= 45) {
                const p1Y = new THREE.Vector3(cajaLocal.max.x, cajaLocal.min.y, cajaLocal.max.z);
                const p2Y = new THREE.Vector3(cajaLocal.max.x, cajaLocal.max.y, cajaLocal.max.z);
                const dirOffsetY = new THREE.Vector3(1, 0, 0);
                grupoCotas.add(crearLineaCotaArquitectonica(p1Y, p2Y, dirOffsetY, offsetExterior + 15, `${(altoMundo / 50).toFixed(2)} m`));
            }
        });
    }

    function recalcularTamanoTerreno() {
        let maxDistancia = 0;
        const margen = 150; 

        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            const dist = Math.max(Math.abs(obj.position.x), Math.abs(obj.position.z));
            if (dist > maxDistancia) {
                maxDistancia = dist;
            }
        }

        const radioNecesario = maxDistancia + margen;
        const tamanoRequerido = Math.max(1000, Math.ceil(radioNecesario / 500) * 1000);

        cambiarTamanoTerreno(tamanoRequerido);
    }

    const geometriaBloque = new THREE.BoxGeometry(50, 50, 50); 
    const geometriaHabitacion = new THREE.BoxGeometry(200, 100, 200); 

    const loader = new THREE.GLTFLoader();
    const dracoLoader = new THREE.DRACOLoader();
    dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
    loader.setDRACOLoader(dracoLoader);
    const cacheModelos = {};

    function cargarModeloOptimizado(url, callback) {
        if (cacheModelos[url]) {
            callback(cacheModelos[url].clone());
            return;
        }
        loader.load(
            url,
            (gltf) => {
                cacheModelos[url] = gltf.scene;
                callback(gltf.scene.clone());
            },
            undefined,
            (error) => console.error("Error cargando modelo:", error)
        );
    }

    let modeloActualGLTF = null;
    let dimensionesBaseActual = new THREE.Vector3(50, 50, 50);
    let centroOffsetBase = new THREE.Vector3(0, 0, 0);
    let minYBase = -25;

    const materialFantasma = new THREE.MeshBasicMaterial({ color: 0x00ff00, opacity: 0.5, transparent: true });
    let bloqueFantasma = new THREE.Mesh(geometriaBloque, materialFantasma);
    bloqueFantasma.visible = false;
    scene.add(bloqueFantasma);

    const materialRojoEliminar = new THREE.MeshBasicMaterial({ color: 0xff4444, transparent: true, opacity: 0.35 });
    let objetoResaltado = null;

    function resaltarObjeto(obj) {
        if (objetoResaltado === obj) return;
        restaurarResaltado();
        if (!obj || obj === plano) return;
        objetoResaltado = obj;
        objetoResaltado.traverse((child) => {
            if (child.isMesh) {
                if (!child.userData.matOriginal) child.userData.matOriginal = child.material;
                child.material = materialRojoEliminar;
            }
        });
    }

    function restaurarResaltado() {
        if (objetoResaltado) {
            objetoResaltado.traverse((child) => {
                if (child.isMesh && child.userData.matOriginal) child.material = child.userData.matOriginal;
            });
            objetoResaltado = null;
        }
    }

    function seleccionarElemento(url3D, precio, esHabitacion, nombreTextura, nombreElemento, categoriaElemento) {
        precioActual = precio;
        modoConstruccion = esHabitacion ? 'habitacion' : 'material';
        urlActual = url3D;                               
        texturaActual = nombreTextura || 'concreto';     
        nombreActual = nombreElemento || (esHabitacion ? 'Módulo Habitacional' : 'Material Base');
        categoriaActual = categoriaElemento || (esHabitacion ? 'modulo_prehecho' : (window.mapaCategoriasMateriales && window.mapaCategoriasMateriales[nombreElemento] ? window.mapaCategoriasMateriales[nombreElemento] : 'Estructura'));
        modeloActualGLTF = null;
        rotacionActual = 0;
        escalaActual = 1.0; 
        if (bloqueFantasma) {
            bloqueFantasma.rotation.y = 0;
            bloqueFantasma.scale.set(1, 1, 1);
        }

        if (url3D) {
            cargarModeloOptimizado(url3D, (modeloCargado) => {
                if (urlActual !== url3D) return; // Evita desfase si el usuario cambió rápido de modelo

                const caja = new THREE.Box3().setFromObject(modeloCargado);
                const tamano = new THREE.Vector3();
                caja.getSize(tamano);
                const tamanoObjetivo = esHabitacion ? 200 : 50; 
                const maxDimension = Math.max(tamano.x, tamano.z);
                
                if (maxDimension > 0) {
                    const escala = tamanoObjetivo / maxDimension;
                    modeloCargado.scale.set(escala, escala, escala);
                    modeloCargado.updateMatrixWorld(true);
                }
                
                const cajaEscalada = new THREE.Box3().setFromObject(modeloCargado);
                modeloCargado.position.y -= cajaEscalada.min.y;
                modeloCargado.updateMatrixWorld(true);

                modeloActualGLTF = new THREE.Group();
                modeloActualGLTF.add(modeloCargado);
                modeloActualGLTF.updateMatrixWorld(true);

                // Medir caja real exacta para apilado vertical y encaje lateral sin solapamientos
                const cajaFinalBase = new THREE.Box3().setFromObject(modeloActualGLTF);
                cajaFinalBase.getSize(dimensionesBaseActual);
                cajaFinalBase.getCenter(centroOffsetBase);
                minYBase = cajaFinalBase.min.y;

                scene.remove(bloqueFantasma);
                bloqueFantasma = modeloActualGLTF.clone();
                bloqueFantasma.traverse((child) => { if (child.isMesh) child.material = materialFantasma; });
                bloqueFantasma.rotation.y = rotacionActual;
                bloqueFantasma.scale.set(escalaActual, escalaActual, escalaActual);
                bloqueFantasma.visible = false;
                scene.add(bloqueFantasma);
            });
        } else {
            materialActual = nombreTextura || 'concreto';
            dimensionesBaseActual.set(esHabitacion ? 200 : 50, esHabitacion ? 100 : 50, esHabitacion ? 200 : 50);
            centroOffsetBase.set(0, 0, 0);
            minYBase = esHabitacion ? -50 : -25;

            scene.remove(bloqueFantasma);
            bloqueFantasma = new THREE.Mesh(esHabitacion ? geometriaHabitacion : geometriaBloque, materialFantasma);
            bloqueFantasma.visible = false;
            scene.add(bloqueFantasma);
        }
    }

    const contenedorMateriales = document.getElementById('lista-materiales');
    const contenedorHabitaciones = document.getElementById('lista-habitaciones');
    const contenedorMisDisenos = document.getElementById('grid-disenos');

    [contenedorMateriales, contenedorHabitaciones, contenedorMisDisenos].forEach(contenedor => {
        if (!contenedor) return;
        contenedor.addEventListener('wheel', (evento) => {
            if (evento.deltaY !== 0) {
                evento.preventDefault(); 
                
                contenedor.scrollBy({
                    left: evento.deltaY * 1.2, 
                    behavior: 'smooth'         
                });
            }
        }, { passive: false });
    });

    fetch('/api/materiales-3d/')
        .then(response => response.json())
        .then(data => {
            if (contenedorMateriales) contenedorMateriales.innerHTML = ''; 
            if (contenedorHabitaciones) {
                contenedorHabitaciones.innerHTML = '';
                contenedorHabitaciones.style.display = 'none'; 
            }
            
            const contenedorFiltros = document.getElementById('filtros-categorias');
            
            if (data.materiales && data.materiales.length > 0) {
                let categoriasDB = [...new Set(data.materiales.map(mat => mat.categoria))];
                const otrasCategorias = categoriasDB.filter(c => c !== 'Estructura' && c !== 'Sin Categoría');
                
                const categoriasUnicas = ['Todos'];
                if (categoriasDB.includes('Estructura')) categoriasUnicas.push('Estructura');
                categoriasUnicas.push(...otrasCategorias.sort()); 
                if (categoriasDB.includes('Sin Categoría')) categoriasUnicas.push('Sin Categoría');
                
                if (data.casas && data.casas.length > 0) {
                    categoriasUnicas.push('Módulos Prehechos');
                }
                
                if (contenedorFiltros) {
                    contenedorFiltros.innerHTML = '';
                    
                    categoriasUnicas.forEach((cat, index) => {
                        const btnTab = document.createElement('button');
                        btnTab.textContent = cat;
                        btnTab.className = `tab-categoria ${index === 0 ? 'activa' : ''}`;
                        
                        btnTab.addEventListener('click', () => {
                            document.querySelectorAll('.tab-categoria').forEach(b => b.classList.remove('activa'));
                            btnTab.classList.add('activa');
                            
                            if (cat === 'Módulos Prehechos') {
                                if (contenedorMateriales) contenedorMateriales.style.display = 'none';
                                if (contenedorHabitaciones) contenedorHabitaciones.style.display = 'flex';
                            } else {
                                if (contenedorMateriales) contenedorMateriales.style.display = 'flex';
                                if (contenedorHabitaciones) contenedorHabitaciones.style.display = 'none';
                                
                                document.querySelectorAll('.btn-mat-3d').forEach(btnMat => {
                                    const categoriaMat = btnMat.dataset.categoria;
                                    if (cat === 'Todos' || categoriaMat === cat) {
                                        btnMat.style.display = 'inline-block';
                                    } else {
                                        btnMat.style.display = 'none';
                                    }
                                });
                            }
                        });
                        contenedorFiltros.appendChild(btnTab);
                    });
                }
                
                window.mapaCategoriasMateriales = window.mapaCategoriasMateriales || {};
                if (data.materiales) {
                    data.materiales.forEach(m => {
                        if (m.nombre && m.categoria) {
                            window.mapaCategoriasMateriales[m.nombre] = m.categoria;
                            window.mapaCategoriasMateriales[m.nombre.toLowerCase()] = m.categoria;
                        }
                    });
                }
                if (data.habitaciones) {
                    data.habitaciones.forEach(h => {
                        if (h.nombre) {
                            window.mapaCategoriasMateriales[h.nombre] = 'modulo_prehecho';
                            window.mapaCategoriasMateriales[h.nombre.toLowerCase()] = 'modulo_prehecho';
                        }
                    });
                }

                data.materiales.forEach((mat, index) => {
                    const btn = document.createElement('button');
                    btn.className = `btn-mat-3d ${index === 0 ? 'activo' : ''}`;
                    btn.dataset.categoria = mat.categoria;
                    const precioFormateado = new Intl.NumberFormat('es-CL').format(mat.costo || mat.coste || 0); 
                    
                    if (mat.imagen) {
                        btn.innerHTML = `<img src="${mat.imagen}" alt="${mat.nombre}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 8px; pointer-events: none;">`;
                    } else {
                        btn.innerHTML = `<span style="font-size: 1.8rem; pointer-events: none;">🧱</span>`;
                    }
                    
                    btn.addEventListener('mouseenter', () => {
                        tooltipCatalogo.innerHTML = `<span style="font-size: 10px; color: #a0aec0;">${mat.categoria}</span><br>${mat.nombre}<br><strong>$${precioFormateado} CLP</strong>`;
                        tooltipCatalogo.style.display = 'block';
                        const rect = btn.getBoundingClientRect();
                        tooltipCatalogo.style.left = (rect.left + (rect.width / 2)) + 'px';
                        tooltipCatalogo.style.top = (rect.top - tooltipCatalogo.offsetHeight - 8) + 'px';
                    });
                    
                    btn.addEventListener('mouseleave', () => {
                        tooltipCatalogo.style.display = 'none';
                    });
                    
                    btn.addEventListener('click', function() {
                        document.querySelectorAll('.btn-mat-3d, .btn-hab-3d, .btn-casa-3d').forEach(b => b.classList.remove('activo'));
                        this.classList.add('activo');
                        seleccionarElemento(mat.archivo_3d, mat.coste || mat.costo, false, mat.textura_key, mat.nombre, mat.categoria);
                    });
                    
                    if (contenedorMateriales) contenedorMateriales.appendChild(btn);
                    if (index === 0) seleccionarElemento(mat.archivo_3d, mat.coste || mat.costo, false, mat.textura_key, mat.nombre, mat.categoria);
                });
            }
            
            if (data.casas && data.casas.length > 0) {
                data.casas.forEach(casa => {
                    const btn = document.createElement('button');
                    btn.className = 'btn-casa-3d btn-hab-3d'; 
                    const costoTotalFormateado = new Intl.NumberFormat('es-CL').format(casa.costo_total);
                    
                    if (casa.imagen_captura) {
                        btn.innerHTML = `<img src="${casa.imagen_captura}" alt="${casa.nombre}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 8px; pointer-events: none;">`;
                    } else {
                        btn.innerHTML = `<span style="font-size: 1.8rem; pointer-events: none;">🏠</span>`;
                    }
                    
                    btn.addEventListener('mouseenter', () => {
                        tooltipCatalogo.innerHTML = `${casa.nombre} (Área: ${casa.area_cuadrada} m²)<br><strong>$${costoTotalFormateado} CLP</strong>`;
                        tooltipCatalogo.style.display = 'block';
                        const rect = btn.getBoundingClientRect();
                        tooltipCatalogo.style.left = (rect.left + (rect.width / 2)) + 'px';
                        tooltipCatalogo.style.top = (rect.top - tooltipCatalogo.offsetHeight - 8) + 'px';
                    });
                    
                    btn.addEventListener('mouseleave', () => {
                        tooltipCatalogo.style.display = 'none';
                    });
                    
                    btn.addEventListener('click', async function() {
                        document.querySelectorAll('.btn-mat-3d, .btn-hab-3d, .btn-casa-3d').forEach(b => b.classList.remove('activo'));
                        this.classList.add('activo');
                        
                        const confirmacion = await DialogoUI.confirm(`¿Deseas cargar la casa prefabricada "${casa.nombre}"? Esto reemplazará tu diseño actual en pantalla.`);
                        
                        if (confirmacion) {
                            if (typeof grupoCotas !== 'undefined') {
                                while(grupoCotas.children.length > 0) {
                                    grupoCotas.remove(grupoCotas.children[0]);
                                }
                            }
                            pisoActivo = 0;
                            limpiarGrupoTecho();
                            
                            const proyectoCopia = { ...casa, id: null }; 
                            
                            cargarEscenaDesdeJSON(proyectoCopia, scene, objetosInteractuables, camera, controles, (nuevoCosto, idProyecto, nombreProyecto, descProyecto) => {
                                costoTotal = nuevoCosto; 
                                proyectoCargadoId = null;       
                                proyectoCargadoNombre = nombreProyecto; 
                                proyectoCargadoDescripcion = descProyecto || "";
                                localStorage.setItem('proyecto_hc_descripcion', proyectoCargadoDescripcion);
                                
                                if (uiTotal) uiTotal.textContent = `$${new Intl.NumberFormat('es-CL').format(costoTotal)}`;
                                actualizarListaUI();       
                                recalcularTamanoTerreno(); 
                                actualizarEstadoBotones(); 
                                
                                if (typeof calcularYMostrarPerimetro === 'function') calcularYMostrarPerimetro();
                            });
                        }
                    });
                    
                    if (contenedorHabitaciones) contenedorHabitaciones.appendChild(btn);
                });
            }
        })
        .catch(error => console.error("Error cargando el catálogo:", error));

    function actualizarListaUI() {
        const listaUI = document.getElementById('lista-objetos-ui');
        if (!listaUI) return; 

        const conteoObjetos = {};
        
        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            const nombre = obj.userData.nombre || (obj.userData.tipo === 'habitacion' ? 'Módulo Habitacional' : 'Bloque Material');
            const precio = obj.userData.precio || 0;

            if (!conteoObjetos[nombre]) {
                conteoObjetos[nombre] = { cantidad: 0, subtotal: 0 };
            }
            conteoObjetos[nombre].cantidad += 1;
            conteoObjetos[nombre].subtotal += precio;
        }

        listaUI.innerHTML = '';
        const nombres = Object.keys(conteoObjetos);
        
        if (nombres.length === 0) {
            listaUI.innerHTML = '<li class="item-vacio">No hay elementos en la escena</li>';
            return;
        }

        nombres.forEach(nombre => {
            const datos = conteoObjetos[nombre];
            const subtotalFormateado = new Intl.NumberFormat('es-CL').format(datos.subtotal);
            
            const li = document.createElement('li');
            li.className = 'item-lista-objeto';
            li.innerHTML = `
                <div>
                    <span class="nombre-item">${nombre}</span>
                    <span class="cantidad-item">x${datos.cantidad}</span>
                </div>
                <span class="subtotal-item">$${subtotalFormateado}</span>
            `;
            listaUI.appendChild(li);
        });
    }

    function actualizarPresupuesto(valor) {
        costoTotal += valor;
        if (uiTotal) uiTotal.textContent = `$${new Intl.NumberFormat('es-CL').format(costoTotal)}`;
        actualizarListaUI();
    }

    document.addEventListener('keydown', (event) => {
        if (event.target.isContentEditable || event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA') return;

        if (event.key.toLowerCase() === 'r') {
            rotacionActual -= Math.PI / 4;
            if (bloqueFantasma) bloqueFantasma.rotation.y = rotacionActual;
        }
        if (event.key.toLowerCase() === 't') {
            alternarTecho();
        }
        if (!event.ctrlKey && !event.metaKey && !event.altKey) {
            if (event.key === '0') {
                seleccionarPiso(0);
            } else if (event.key >= '1' && event.key <= '9') {
                seleccionarPiso(parseInt(event.key, 10));
            }
        }
        if (event.key === '+' || event.key === '=') {
            escalaActual += 0.1;
            if (bloqueFantasma) bloqueFantasma.scale.set(escalaActual, escalaActual, escalaActual);
        }
        if (event.key === '-') {
            escalaActual = Math.max(0.1, escalaActual - 0.1); 
            if (bloqueFantasma) bloqueFantasma.scale.set(escalaActual, escalaActual, escalaActual);
        }
    });

    document.addEventListener('keyup', (event) => {
        if (event.key === 'Shift') {
            restaurarResaltado();
            if (tooltip) tooltip.style.display = 'none';
        }
    });

    function guardarEscenaLocal() {
        const datosGuardados = [];
        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            datosGuardados.push({
                posX: obj.position.x, posY: obj.position.y, posZ: obj.position.z,
                rotY: obj.rotation.y,
                escalaX: obj.scale.x, escalaY: obj.scale.y, escalaZ: obj.scale.z,
                escala: obj.scale.x,
                precio: obj.userData.precio, tipo: obj.userData.tipo,
                url3D: obj.userData.url3D, textura: obj.userData.textura, nombre: obj.userData.nombre
            });
        }
        localStorage.setItem('proyecto_homecount', JSON.stringify(datosGuardados));
        guardarCamaraLocal();
        if (proyectoCargadoId) localStorage.setItem('proyecto_hc_id', proyectoCargadoId);
        if (proyectoCargadoNombre) localStorage.setItem('proyecto_hc_nombre', proyectoCargadoNombre);
        if (proyectoCargadoDescripcion) localStorage.setItem('proyecto_hc_descripcion', proyectoCargadoDescripcion);
    }
    function guardarCamaraLocal() {
        const camEstado = {
            posX: camera.position.x, posY: camera.position.y, posZ: camera.position.z,
            targetX: controles.target.x, targetY: controles.target.y, targetZ: controles.target.z
        };
        localStorage.setItem('camara_homecount', JSON.stringify(camEstado));
    }

    function cargarCamaraLocal() {
        const camString = localStorage.getItem('camara_homecount');
        if (camString) {
            const cam = JSON.parse(camString);
            camera.position.set(cam.posX, cam.posY, cam.posZ);
            controles.target.set(cam.targetX, cam.targetY, cam.targetZ);
            controles.update();
        }
    }

    function cargarEscenaLocal() {
        const datosString = localStorage.getItem('proyecto_homecount');
        
        if (!datosString) return;
        const idLocal = localStorage.getItem('proyecto_hc_id');
        const nombreLocal = localStorage.getItem('proyecto_hc_nombre');
        const descLocal = localStorage.getItem('proyecto_hc_descripcion');
        
        if (idLocal) proyectoCargadoId = idLocal;
        if (descLocal) proyectoCargadoDescripcion = descLocal;
        if (nombreLocal) {
            proyectoCargadoNombre = nombreLocal;
            if (typeof actualizarNombreInterfaz === 'function') actualizarNombreInterfaz(proyectoCargadoNombre);
        }

        const datosGuardados = JSON.parse(datosString);
        
        datosGuardados.forEach(item => {
            const escX = Number(item.escalaX ?? item.escala ?? 1.0) || 1.0;
            const escY = Number(item.escalaY ?? item.escala ?? escX) || 1.0;
            const escZ = Number(item.escalaZ ?? item.escala ?? escX) || 1.0;

            if (item.url3D) {
                cargarModeloOptimizado(item.url3D, (modelo) => {
                    const caja = new THREE.Box3().setFromObject(modelo);
                    const tamano = new THREE.Vector3();
                    caja.getSize(tamano);
                    const maxDimension = Math.max(tamano.x, tamano.z);
                    
                    if (maxDimension > 0) {
                        const escalaBase = (item.tipo === 'habitacion' ? 200 : 50) / maxDimension;
                        modelo.scale.set(escalaBase, escalaBase, escalaBase);
                        modelo.updateMatrixWorld(true);
                    }
                    
                    const cajaEscalada = new THREE.Box3().setFromObject(modelo);
                    modelo.position.y -= cajaEscalada.min.y;

                    const grupo = new THREE.Group();
                    grupo.add(modelo);
                    grupo.position.set(item.posX, item.posY, item.posZ);
                    grupo.rotation.y = item.rotY || 0;
                    grupo.scale.set(escX, escY, escZ); // La escala del usuario va en el grupo
                    grupo.userData = { precio: item.precio, tipo: item.tipo, url3D: item.url3D, textura: item.textura, nombre: item.nombre, escala: escX, categoria: item.categoria || (window.mapaCategoriasMateriales && window.mapaCategoriasMateriales[item.nombre]) || '' };
                    scene.add(grupo);
                    objetosInteractuables.push(grupo);
                    actualizarPresupuesto(item.precio);
                    recalcularTamanoTerreno(); 
                    actualizarEstadoBotones(); 
                    actualizarVisibilidadPisos();
                });
            } else {
                const geo = (item.tipo === 'habitacion') ? geometriaHabitacion : geometriaBloque;
                const mat = texturas[item.textura] || texturas['concreto'];
                const malla = new THREE.Mesh(geo, mat);
                malla.position.set(item.posX, item.posY, item.posZ);
                malla.rotation.y = item.rotY || 0;
                malla.scale.set(escX, escY, escZ);
                malla.userData = { precio: item.precio, tipo: item.tipo, url3D: null, textura: item.textura, nombre: item.nombre, escala: escX, categoria: item.categoria || (window.mapaCategoriasMateriales && window.mapaCategoriasMateriales[item.nombre]) || '' };
                scene.add(malla);
                objetosInteractuables.push(malla);
                actualizarPresupuesto(item.precio);
                recalcularTamanoTerreno(); 
                actualizarEstadoBotones(); 
                actualizarVisibilidadPisos();
            }
        });
    }

   async function cargarEscenaDesdeJSON(proyecto, scene, objetos, camera, controles, callbackActualizarUI) {
        let datosEscena = typeof proyecto.datos_escena === 'string' ? JSON.parse(proyecto.datos_escena) : proyecto.datos_escena;

        for (let i = objetos.length - 1; i >= 1; i--) scene.remove(objetos[i]);
        objetos.length = 1; 
        let nuevoCostoTotal = 0;

        const promesas = datosEscena.map((item) => {
            nuevoCostoTotal += Number(item.precio || 0);
            const escX = Number(item.escalaX ?? item.escala ?? 1.0) || 1.0;
            const escY = Number(item.escalaY ?? item.escala ?? escX) || 1.0;
            const escZ = Number(item.escalaZ ?? item.escala ?? escX) || 1.0;

            return new Promise((resolve) => {
                if (item.url3D) {
                    cargarModeloOptimizado(item.url3D, (modelo) => {
                        const boxOriginal = new THREE.Box3().setFromObject(modelo);
                        const sizeOriginal = boxOriginal.getSize(new THREE.Vector3());
                        const esHabitacion = item.tipo === 'habitacion';
                        const maxDimension = Math.max(sizeOriginal.x, sizeOriginal.z);
                        
                        if (maxDimension > 0) {
                            const escalaBase = (esHabitacion ? 200 : 50) / maxDimension;
                            modelo.scale.set(escalaBase, escalaBase, escalaBase);
                            modelo.updateMatrixWorld(true);
                        }

                        const boxEscalado = new THREE.Box3().setFromObject(modelo);
                        modelo.position.y -= boxEscalado.min.y;

                        const grupo = new THREE.Group();
                        grupo.add(modelo);
                        grupo.position.set(item.posX, item.posY, item.posZ);
                        grupo.rotation.y = item.rotY || 0;
                        grupo.scale.set(escX, escY, escZ); // La escala del usuario va en el grupo
                        
                        grupo.userData = {
                            precio: item.precio || 0, tipo: item.tipo || "material",
                            url3D: item.url3D, textura: item.textura || "concreto",
                            nombre: item.nombre || "Modelo 3D", escala: escX,
                            categoria: item.categoria || (window.mapaCategoriasMateriales && window.mapaCategoriasMateriales[item.nombre]) || ''
                        };

                        scene.add(grupo);
                        objetos.push(grupo); 
                        resolve();
                    });
                } else {
                    const isHab = item.tipo === 'habitacion';
                    const geo = isHab ? geometriaHabitacion : geometriaBloque;
                    const mat = texturas[item.textura] || texturas['concreto']; 
                    const malla = new THREE.Mesh(geo, mat);
                    malla.position.set(item.posX, item.posY, item.posZ);
                    malla.rotation.y = item.rotY || 0;
                    malla.scale.set(escX, escY, escZ);
                    malla.userData = { 
                        precio: item.precio, tipo: item.tipo, url3D: null, 
                        textura: item.textura, nombre: item.nombre, escala: escX,
                        categoria: item.categoria || (window.mapaCategoriasMateriales && window.mapaCategoriasMateriales[item.nombre]) || ''
                    };
                    scene.add(malla);
                    objetos.push(malla); 
                    resolve();
                }
            });
        });

        await Promise.all(promesas);

        if (proyecto.datos_camara) {
            let cam = typeof proyecto.datos_camara === 'string' ? JSON.parse(proyecto.datos_camara) : proyecto.datos_camara;
            camera.position.set(cam.posX, cam.posY, cam.posZ);
            controles.target.set(cam.targetX, cam.targetY, cam.targetZ);
            controles.update();
        }

        if (callbackActualizarUI) {
            callbackActualizarUI(nuevoCostoTotal, proyecto.id, proyecto.nombre, proyecto.descripcion);
        }
    }
    
    let temporizadorAutoGuardado = null;

    if (!document.getElementById('estilo-spinner-guardado')) {
        const style = document.createElement('style');
        style.id = 'estilo-spinner-guardado';
        style.innerHTML = `
            @keyframes spinAutoGuardado { to { transform: rotate(360deg); } }
            .ruedita-carga { display: inline-block; width: 12px; height: 12px; border: 2px solid rgba(255,255,255,0.3); border-radius: 50%; border-top-color: #fff; animation: spinAutoGuardado 1s linear infinite; margin-right: 8px; vertical-align: middle; }
        `;
        document.head.appendChild(style);
    }

    let cartelAutoGuardado = document.getElementById('cartel-autoguardado');
    if (!cartelAutoGuardado) {
        cartelAutoGuardado = document.createElement('div');
        cartelAutoGuardado.id = 'cartel-autoguardado';
        cartelAutoGuardado.style.position = 'fixed';
        cartelAutoGuardado.style.top = '185px'; 
        cartelAutoGuardado.style.left = '50%';
        cartelAutoGuardado.style.transform = 'translateX(-50%)';
        cartelAutoGuardado.style.backgroundColor = 'rgba(44, 62, 80, 0.9)'; 
        cartelAutoGuardado.style.color = '#ffffff';
        cartelAutoGuardado.style.padding = '8px 20px';
        cartelAutoGuardado.style.borderRadius = '20px';
        cartelAutoGuardado.style.fontSize = '13px';
        cartelAutoGuardado.style.fontWeight = 'bold';
        cartelAutoGuardado.style.boxShadow = '0px 4px 6px rgba(0,0,0,0.1)';
        cartelAutoGuardado.style.opacity = '0';
        cartelAutoGuardado.style.transition = 'opacity 0.3s ease, background-color 0.3s ease';
        cartelAutoGuardado.style.pointerEvents = 'none';
        cartelAutoGuardado.style.zIndex = '1000';
        cartelAutoGuardado.style.display = 'flex';
        cartelAutoGuardado.style.alignItems = 'center';
        document.body.appendChild(cartelAutoGuardado);
    }

    async function autoGuardarEnBaseDeDatos() {
        // Bloqueo: Si no hay un ID de proyecto válido (es invitado o proyecto nuevo no guardado), abortamos silenciosamente.
        if (!proyectoCargadoId) return;

        if (cartelAutoGuardado) {
            cartelAutoGuardado.innerHTML = '<span class="ruedita-carga"></span> Guardando diseño...';
            cartelAutoGuardado.style.backgroundColor = 'rgba(243, 156, 18, 0.9)'; 
            cartelAutoGuardado.style.opacity = '1';
        }

        let capturaBase64 = null;
        if (typeof scene !== 'undefined' && typeof renderer !== 'undefined') {
            renderer.render(scene, camera); 
            capturaBase64 = renderer.domElement.toDataURL("image/png");
        }

        const datosEscena = [];
        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            datosEscena.push({
                posX: obj.position.x, posY: obj.position.y, posZ: obj.position.z,
                rotY: obj.rotation.y, escalaX: obj.scale.x, escalaY: obj.scale.y, escalaZ: obj.scale.z,
                precio: obj.userData.precio || 0, tipo: obj.userData.tipo || "material",
                url3D: obj.userData.url3D || null, textura: obj.userData.textura || "concreto",
                nombre: obj.userData.nombre || "Bloque"
            });
        }

        const payload = {
            proyecto_id: proyectoCargadoId,
            nombre_proyecto: proyectoCargadoNombre,
            descripcion: typeof proyectoCargadoDescripcion !== 'undefined' ? proyectoCargadoDescripcion : "", 
            costo_total: typeof costoTotal !== 'undefined' ? costoTotal : 0,
            datos_escena: datosEscena,
            datos_camara: {
                posX: camera.position.x, posY: camera.position.y, posZ: camera.position.z,
                targetX: controles.target.x, targetY: controles.target.y, targetZ: controles.target.z
            },
            captura_base64: capturaBase64,
            es_prefabricada: window.esPrefabricadaActiva || false
        };

        try {
            const peticionDjango = fetch('/api/guardar-diseno/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': typeof obtenerCookieCSRF === 'function' ? obtenerCookieCSRF('csrftoken') : ''
                },
                body: JSON.stringify(payload)
            });
            
            const esperaVisual = new Promise(resolve => setTimeout(resolve, 1500));
            const [response] = await Promise.all([peticionDjango, esperaVisual]);

            if (response.ok) {
                if (cartelAutoGuardado) {
                    cartelAutoGuardado.innerHTML = '✔️ Progreso guardado';
                    cartelAutoGuardado.style.backgroundColor = 'rgba(46, 204, 113, 0.9)'; 
                    setTimeout(() => cartelAutoGuardado.style.opacity = '0', 2500);
                }
            }
        } catch (err) {
            console.error("❌ Error en autoguardado:", err);
            if (cartelAutoGuardado) {
                cartelAutoGuardado.innerHTML = '❌ Error al guardar';
                cartelAutoGuardado.style.backgroundColor = 'rgba(231, 76, 60, 0.9)'; 
                setTimeout(() => cartelAutoGuardado.style.opacity = '0', 3000);
            }
        }
    }

    function dispararAutoGuardado() {
        if (!proyectoCargadoId) return; 
        if (temporizadorAutoGuardado) clearTimeout(temporizadorAutoGuardado);
        temporizadorAutoGuardado = setTimeout(() => { autoGuardarEnBaseDeDatos(); }, 2000); 
    }

    function limpiarSesion3D() {
        localStorage.removeItem('proyecto_homecount');
        localStorage.removeItem('camara_homecount');
        localStorage.removeItem('proyecto_hc_id');
        localStorage.removeItem('proyecto_hc_nombre');
        localStorage.removeItem('proyecto_hc_descripcion');
        localStorage.removeItem('diseno_temporal_cargado'); 
    }
    
    function actualizarNombreInterfaz(nombre) {
        const displayNombre = document.getElementById('display-nombre-proyecto');
        if (displayNombre) {
            const nombreMostrar = nombre && nombre.trim() !== "" ? nombre : "Nuevo Proyecto";
            displayNombre.textContent = nombreMostrar;
        }
    }
    
    async function autocompletarUltimoDiseño() {
        const params = new URLSearchParams(window.location.search);
        const prefabId = params.get('prefab_id');

        if (prefabId) {
            try {
                const response = await fetch('/api/obtener-casas-prefabricadas/');
                const data = await response.json();
                
                if (data.estado === 'exito' && data.disenos) {
                    const modelo = data.disenos.find(d => String(d.id) === String(prefabId));
                    if (modelo) {
                        const proyectoCopia = { ...modelo, id: null };
                        const callbackActualizarUI = (nuevoCosto, idProyecto, nombreProyecto, descProyecto) => {
                            costoTotal = nuevoCosto;
                            proyectoCargadoId = idProyecto;
                            proyectoCargadoNombre = nombreProyecto;
                            proyectoCargadoDescripcion = descProyecto || "";
                            pisoActivo = 0;
                            
                            if (typeof actualizarNombreInterfaz === 'function') actualizarNombreInterfaz(proyectoCargadoNombre);
                            if (uiTotal) uiTotal.textContent = `$${new Intl.NumberFormat('es-CL').format(costoTotal)}`;
                            actualizarListaUI();
                            recalcularTamanoTerreno();
                            actualizarEstadoBotones();
                            if (typeof calcularYMostrarPerimetro === 'function') calcularYMostrarPerimetro();
                        };
                        await cargarEscenaDesdeJSON(proyectoCopia, scene, objetosInteractuables, camera, controles, callbackActualizarUI);
                        return;
                    } 
                }
            } catch (err) {
                console.error("Error de red al consultar la casa prefabricada:", err);
            }
        }

        const btnGuardarVerificacion = document.getElementById('btn-guardar-modelo');
        if (!btnGuardarVerificacion) {
            cargarEscenaLocal();
            if (typeof cargarCamaraLocal === 'function') cargarCamaraLocal();
            actualizarListaUI();
            actualizarEstadoBotones();
            actualizarVisibilidadPisos();
            return; 
        }

        try {
            // --- NUEVO: Determinar la ruta según el rol para buscar su último diseño ---
            const esAdmin = typeof window.esAdminGlobal !== 'undefined' && window.esAdminGlobal;
            const urlFetch = esAdmin ? '/api/obtener-casas-prefabricadas/' : '/api/obtener-disenos/';

            const response = await fetch(urlFetch);
            const data = await response.json();

            if (response.ok && data.disenos && data.disenos.length > 0) {
               const idMemoria = localStorage.getItem('proyecto_hc_id');
               let proyectoAcargar = null;

                // 1. Intentar cargar el que estaba en memoria (si el usuario solo recargó la página)
                if (idMemoria) {
                    proyectoAcargar = data.disenos.find(p => String(p.id) === String(idMemoria));
                } 
                
                // 2. --- NUEVO: Si no hay ID en memoria (por inicio de sesión fresco),
                // tomar el último modificado (el primero de la lista devuelta por Django).
                if (!proyectoAcargar) {
                    proyectoAcargar = data.disenos[0]; 
                }

                if (proyectoAcargar) {
                    localStorage.removeItem('proyecto_homecount');
                    localStorage.removeItem('camara_homecount');

                    const callbackActualizarUI = (nuevoCosto, idProyecto, nombreProyecto, descProyecto) => {
                        costoTotal = nuevoCosto; 
                        proyectoCargadoId = idProyecto;       
                        proyectoCargadoNombre = nombreProyecto; 
                        proyectoCargadoDescripcion = descProyecto || "";
                        pisoActivo = 0;
                        window.esPrefabricadaActiva = esAdmin; // Asegura la ruta de guardado si es admin
                        
                        if (uiTotal) uiTotal.textContent = `$${new Intl.NumberFormat('es-CL').format(costoTotal)}`;
                        actualizarListaUI();       
                        recalcularTamanoTerreno(); 
                        actualizarEstadoBotones(); 

                        if (typeof actualizarNombreInterfaz === 'function') actualizarNombreInterfaz(proyectoCargadoNombre);
                        
                        if (proyectoCargadoId) localStorage.setItem('proyecto_hc_id', proyectoCargadoId);
                        if (proyectoCargadoNombre) localStorage.setItem('proyecto_hc_nombre', proyectoCargadoNombre);
                        localStorage.setItem('proyecto_hc_descripcion', proyectoCargadoDescripcion);
                        
                        if (typeof calcularYMostrarPerimetro === 'function') calcularYMostrarPerimetro();
                    };
                    
                    await cargarEscenaDesdeJSON(proyectoAcargar, scene, objetosInteractuables, camera, controles, callbackActualizarUI);
                    return; 
                }
                
                cargarEscenaLocal();
                if (typeof cargarCamaraLocal === 'function') cargarCamaraLocal();
                actualizarListaUI(); 
                actualizarEstadoBotones(); 
                actualizarVisibilidadPisos();
            } else {
                cargarEscenaLocal();
                if (typeof cargarCamaraLocal === 'function') cargarCamaraLocal();
                actualizarListaUI(); 
                actualizarEstadoBotones(); 
                actualizarVisibilidadPisos();
            }
        } catch (err) {
            cargarEscenaLocal();
            if (typeof cargarCamaraLocal === 'function') cargarCamaraLocal();
            actualizarListaUI(); 
            actualizarEstadoBotones(); 
            actualizarVisibilidadPisos();
        }
    }

    autocompletarUltimoDiseño();
    window.addEventListener('beforeunload', guardarCamaraLocal);

    let inicioX = 0, inicioY = 0;

    function calcularPosicionSnappeada(interseccion, usarGrid = true) {
        // 1. Dimensiones reales en X, Y y Z considerando rotación (R) y escala (+/-)
        const cosRot = Math.abs(Math.cos(rotacionActual));
        const sinRot = Math.abs(Math.sin(rotacionActual));

        const gridTamX = Math.max(1, (dimensionesBaseActual.x * cosRot + dimensionesBaseActual.z * sinRot) * escalaActual);
        const gridTamZ = Math.max(1, (dimensionesBaseActual.x * sinRot + dimensionesBaseActual.z * cosRot) * escalaActual);
        const gridTamY = Math.max(1, dimensionesBaseActual.y * escalaActual);

        // Compensar pivote XZ si el origen del archivo 3D no está en su centro geométrico
        const cosReal = Math.cos(rotacionActual);
        const sinReal = Math.sin(rotacionActual);
        const offsetMundoX = (centroOffsetBase.x * cosReal + centroOffsetBase.z * sinReal) * escalaActual;
        const offsetMundoZ = (-centroOffsetBase.x * sinReal + centroOffsetBase.z * cosReal) * escalaActual;

        // Altura necesaria en Y para que la base del modelo nuevo quede exactamente en y = 0
        const alturaBaseModelo = -minYBase * escalaActual;

        // 2. Transformar la normal de la cara tocada a coordenadas reales del mundo
        let normal = new THREE.Vector3(0, 1, 0);
        if (interseccion.face) {
            const normalMatrix = new THREE.Matrix3().getNormalMatrix(interseccion.object.matrixWorld);
            normal = interseccion.face.normal.clone().applyMatrix3(normalMatrix).normalize();
        }

        const punto = interseccion.point.clone().add(normal.clone().multiplyScalar(0.1));

        // Posicionamiento libre manteniendo Alt (respetando la superficie tocada sin hundirse)
        if (!usarGrid) {
            const yLibre = Math.max(interseccion.point.y + alturaBaseModelo, alturaBaseModelo);
            return { x: punto.x - offsetMundoX, y: yLibre, z: punto.z - offsetMundoZ };
        }

        // Helper para alinear el eje paralelo (centrado si son del mismo tamaño, o bordes para esquinas)
        const alinearEnEje = (valorCursor, minObj, maxObj, tamNuevo, tolerancia = 20) => {
            const centroObj = (minObj + maxObj) / 2;
            const tamObj = maxObj - minObj;
            if (Math.abs(tamObj - tamNuevo) <= 12) return centroObj;

            const opciones = [
                centroObj,
                minObj + tamNuevo / 2,
                maxObj - tamNuevo / 2
            ];
            let mejor = null;
            let menorDist = Infinity;
            for (const op of opciones) {
                const d = Math.abs(valorCursor - op);
                if (d < menorDist) {
                    menorDist = d;
                    mejor = op;
                }
            }
            return menorDist <= tolerancia ? mejor : null;
        };

        // 3. Snap base a la grilla uniforme
        const pasoGridXZ = Math.max(gridTamX, gridTamZ);
        let centroX = Math.floor(punto.x / pasoGridXZ) * pasoGridXZ + (pasoGridXZ / 2);
        let centroZ = Math.floor(punto.z / pasoGridXZ) * pasoGridXZ + (pasoGridXZ / 2);
        let posY = alturaBaseModelo;

        // 4. Si se apunta a otro objeto ya construido (encima, debajo o al costado)
        if (interseccion.object !== plano) {
            let objRaiz = interseccion.object;
            while (objRaiz.parent && objRaiz.parent !== scene) objRaiz = objRaiz.parent;
            objRaiz.updateMatrixWorld(true);
            const cajaObj = new THREE.Box3().setFromObject(objRaiz);

            const absX = Math.abs(normal.x);
            const absY = Math.abs(normal.y);
            const absZ = Math.abs(normal.z);

            // Zona superior tolerante: el 35% superior de la altura del objeto activa el apilado
            const altoObj = cajaObj.max.y - cajaObj.min.y;
            const zonaSuperior = Math.min(altoObj * 0.45, Math.max(10, altoObj * 0.35));
            const esCaraInferior = (absY >= absX && absY >= absZ && normal.y < -0.5);

            const esCaraSuperior = !esCaraInferior && (
                (normal.y > 0.5) ||
                (absY >= absX && absY >= absZ && normal.y > 0) ||
                (interseccion.point.y >= cajaObj.max.y - zonaSuperior)
            );

            if (esCaraSuperior) {
                // Apoyar la base exacta del nuevo modelo completamente encima del tope real (max.y)
                posY = cajaObj.max.y + alturaBaseModelo;
                const ax = alinearEnEje(interseccion.point.x, cajaObj.min.x, cajaObj.max.x, gridTamX, Math.max(25, gridTamX / 2 + 10));
                const az = alinearEnEje(interseccion.point.z, cajaObj.min.z, cajaObj.max.z, gridTamZ, Math.max(25, gridTamZ / 2 + 10));
                if (ax !== null) centroX = ax;
                if (az !== null) centroZ = az;
            } else if (esCaraInferior) {
                // Apoyar justo por debajo si se apunta a la cara inferior de un objeto elevado
                posY = cajaObj.min.y - gridTamY + alturaBaseModelo;
                const ax = alinearEnEje(interseccion.point.x, cajaObj.min.x, cajaObj.max.x, gridTamX, Math.max(25, gridTamX / 2 + 10));
                const az = alinearEnEje(interseccion.point.z, cajaObj.min.z, cajaObj.max.z, gridTamZ, Math.max(25, gridTamZ / 2 + 10));
                if (ax !== null) centroX = ax;
                if (az !== null) centroZ = az;
            } else if (absX >= absZ) {
                // Pegado lateral en X al mismo nivel de piso del objeto tocado
                centroX = (normal.x > 0)
                    ? (cajaObj.max.x + gridTamX / 2)
                    : (cajaObj.min.x - gridTamX / 2);
                posY = cajaObj.min.y + alturaBaseModelo;
                const az = alinearEnEje(punto.z, cajaObj.min.z, cajaObj.max.z, gridTamZ, Math.max(25, gridTamZ * 0.75));
                if (az !== null) centroZ = az;
            } else {
                // Pegado lateral en Z al mismo nivel de piso del objeto tocado
                centroZ = (normal.z > 0)
                    ? (cajaObj.max.z + gridTamZ / 2)
                    : (cajaObj.min.z - gridTamZ / 2);
                posY = cajaObj.min.y + alturaBaseModelo;
                const ax = alinearEnEje(punto.x, cajaObj.min.x, cajaObj.max.x, gridTamX, Math.max(25, gridTamX * 0.75));
                if (ax !== null) centroX = ax;
            }

            posY = Math.max(posY, alturaBaseModelo);
            return { x: centroX - offsetMundoX, y: posY, z: centroZ - offsetMundoZ };
        }
        // 5. Si se apunta al suelo: imán lateral automático con objetos vecinos visibles en el nivel base
        const minYCand = 0;
        const maxYCand = gridTamY;

        const cajasEscena = [];
        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            if (obj && obj.visible) {
                obj.updateMatrixWorld(true);
                cajasEscena.push({ obj, box: new THREE.Box3().setFromObject(obj) });
            }
        }

        const hayColisionInterna = (cx, cz, ignorarObj) => {
            const epsX = Math.min(2, gridTamX * 0.15);
            const epsY = Math.min(3, gridTamY * 0.15);
            const epsZ = Math.min(2, gridTamZ * 0.15);
            const cMinX = cx - gridTamX / 2 + epsX;
            const cMaxX = cx + gridTamX / 2 - epsX;
            const cMinY = minYCand + epsY;
            const cMaxY = maxYCand - epsY;
            const cMinZ = cz - gridTamZ / 2 + epsZ;
            const cMaxZ = cz + gridTamZ / 2 - epsZ;

            for (const item of cajasEscena) {
                if (item.obj === ignorarObj) continue;
                const b = item.box;
                if (cMinX < b.max.x && cMaxX > b.min.x &&
                    cMinY < b.max.y && cMaxY > b.min.y &&
                    cMinZ < b.max.z && cMaxZ > b.min.z) {
                    return true;
                }
            }
            return false;
        };

        let mejorCandidato = null;
        let mejorDistancia = Infinity;
        const margenDeteccion = 18;
        const tolAlineacionX = Math.max(25, gridTamX * 0.75);
        const tolAlineacionZ = Math.max(25, gridTamZ * 0.75);

        for (const item of cajasEscena) {
            const cajaObj = item.box;
            if (maxYCand <= cajaObj.min.y + 1 || minYCand >= cajaObj.max.y - 1) continue;

            const candidatos = [];

            if (
                punto.x >= cajaObj.max.x - 5 &&
                punto.x <= cajaObj.max.x + gridTamX + margenDeteccion &&
                punto.z >= cajaObj.min.z - gridTamZ / 2 - margenDeteccion &&
                punto.z <= cajaObj.max.z + gridTamZ / 2 + margenDeteccion
            ) {
                const az = alinearEnEje(punto.z, cajaObj.min.z, cajaObj.max.z, gridTamZ, tolAlineacionZ);
                candidatos.push({ cx: cajaObj.max.x + gridTamX / 2, cz: az !== null ? az : centroZ });
            }

            if (
                punto.x <= cajaObj.min.x + 5 &&
                punto.x >= cajaObj.min.x - gridTamX - margenDeteccion &&
                punto.z >= cajaObj.min.z - gridTamZ / 2 - margenDeteccion &&
                punto.z <= cajaObj.max.z + gridTamZ / 2 + margenDeteccion
            ) {
                const az = alinearEnEje(punto.z, cajaObj.min.z, cajaObj.max.z, gridTamZ, tolAlineacionZ);
                candidatos.push({ cx: cajaObj.min.x - gridTamX / 2, cz: az !== null ? az : centroZ });
            }

            if (
                punto.z >= cajaObj.max.z - 5 &&
                punto.z <= cajaObj.max.z + gridTamZ + margenDeteccion &&
                punto.x >= cajaObj.min.x - gridTamX / 2 - margenDeteccion &&
                punto.x <= cajaObj.max.x + gridTamX / 2 + margenDeteccion
            ) {
                const ax = alinearEnEje(punto.x, cajaObj.min.x, cajaObj.max.x, gridTamX, tolAlineacionX);
                candidatos.push({ cx: ax !== null ? ax : centroX, cz: cajaObj.max.z + gridTamZ / 2 });
            }

            if (
                punto.z <= cajaObj.min.z + 5 &&
                punto.z >= cajaObj.min.z - gridTamZ - margenDeteccion &&
                punto.x >= cajaObj.min.x - gridTamX / 2 - margenDeteccion &&
                punto.x <= cajaObj.max.x + gridTamX / 2 + margenDeteccion
            ) {
                const ax = alinearEnEje(punto.x, cajaObj.min.x, cajaObj.max.x, gridTamX, tolAlineacionX);
                candidatos.push({ cx: ax !== null ? ax : centroX, cz: cajaObj.min.z - gridTamZ / 2 });
            }

            for (const cand of candidatos) {
                const dist = Math.hypot(punto.x - cand.cx, punto.z - cand.cz);
                if (dist < mejorDistancia && !hayColisionInterna(cand.cx, cand.cz, item.obj)) {
                    mejorDistancia = dist;
                    mejorCandidato = cand;
                }
            }
        }

        if (mejorCandidato) {
            centroX = mejorCandidato.cx;
            centroZ = mejorCandidato.cz;
        }

        return { x: centroX - offsetMundoX, y: posY, z: centroZ - offsetMundoZ };
    }

    function obtenerObjetosVisibles(soloConstruidos = false) {
        return objetosInteractuables.filter(obj => {
            if (soloConstruidos && obj === plano) return false;
            return obj === plano || obj.visible;
        });
    }

    renderer.domElement.addEventListener('pointermove', (event) => {
        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);

        if (event.shiftKey) {
            bloqueFantasma.visible = false;
            const objetosConstruidos = obtenerObjetosVisibles(true);
            const intersecciones = raycaster.intersectObjects(objetosConstruidos, true);

            if (intersecciones.length > 0) {
                let objRaiz = intersecciones[0].object;
                while (objRaiz.parent && objRaiz.parent !== scene) objRaiz = objRaiz.parent;
                resaltarObjeto(objRaiz);

                const nombreItem = objRaiz.userData.nombre || (objRaiz.userData.tipo === 'habitacion' ? 'Módulo Habitacional' : 'Bloque Material');
                const precioRestar = new Intl.NumberFormat('es-CL').format(objRaiz.userData.precio);
                
                tooltip.innerHTML = `🗑️ Eliminar: <strong>${nombreItem}</strong><br><span style="font-weight: normal; font-size: 11px;">Restar: -$${precioRestar}</span>`;
                tooltip.style.left = (event.clientX + 15) + 'px';
                tooltip.style.top = (event.clientY + 15) + 'px';
                tooltip.style.display = 'block';
            } else {
                restaurarResaltado();
                tooltip.style.display = 'none';
            }
        } else {
            restaurarResaltado();
            tooltip.style.display = 'none';

            const intersecciones = raycaster.intersectObjects(obtenerObjetosVisibles(false), true);
            if (intersecciones.length > 0) {
                const interseccion = intersecciones[0]; 
                const pos = calcularPosicionSnappeada(interseccion, !event.altKey);
                bloqueFantasma.position.set(pos.x, pos.y, pos.z);
                bloqueFantasma.visible = true;
                materialFantasma.color.setHex(0x00ff00);
            } else {
                bloqueFantasma.visible = false;
            }
        }
    });

    renderer.domElement.addEventListener('pointerleave', () => {
        bloqueFantasma.visible = false;
        restaurarResaltado();
        if (tooltip) tooltip.style.display = 'none';
    });

    renderer.domElement.addEventListener('pointerdown', (event) => { 
        inicioX = event.clientX; 
        inicioY = event.clientY; 
    });

    renderer.domElement.addEventListener('pointerup', (event) => {
        const distanciaMovida = Math.abs(event.clientX - inicioX) + Math.abs(event.clientY - inicioY);
        if (distanciaMovida > 5) return; 

        const rect = renderer.domElement.getBoundingClientRect();
        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);

        if (event.shiftKey) { 
            const objetosConstruidos = obtenerObjetosVisibles(true);
            const intersecciones = raycaster.intersectObjects(objetosConstruidos, true);

            if (intersecciones.length > 0) {
                let objBorrar = intersecciones[0].object;
                while (objBorrar.parent && objBorrar.parent !== scene) objBorrar = objBorrar.parent;

                restaurarResaltado();
                scene.remove(objBorrar);
                objetosInteractuables.splice(objetosInteractuables.indexOf(objBorrar), 1);
                
                if (objetosInteractuables.length <= 1) {
                    proyectoCargadoId = null;
                    proyectoCargadoNombre = "";
                    actualizarNombreInterfaz("");
                }

                actualizarPresupuesto(-objBorrar.userData.precio);
                recalcularTamanoTerreno(); 
                guardarEscenaLocal();
                dispararAutoGuardado();
                actualizarEstadoBotones(); 
                if (tooltip) tooltip.style.display = 'none';
                calcularYMostrarPerimetro();
            }
        } else { 
            const intersecciones = raycaster.intersectObjects(obtenerObjetosVisibles(false), true);
            if (intersecciones.length > 0) {
                const interseccion = intersecciones[0];
                let nuevoObjeto;

                if (modeloActualGLTF) {
                    nuevoObjeto = modeloActualGLTF.clone();
                } else {
                    const geometriaFinal = (modoConstruccion === 'habitacion') ? geometriaHabitacion : geometriaBloque;
                    const materialVisual = texturas[materialActual] || new THREE.MeshLambertMaterial({ color: 0x95a5a6 });
                    nuevoObjeto = new THREE.Mesh(geometriaFinal, materialVisual);
                }
                
                const pos = calcularPosicionSnappeada(interseccion, !event.altKey);
                nuevoObjeto.position.set(pos.x, pos.y, pos.z);
                nuevoObjeto.rotation.y = rotacionActual;
                nuevoObjeto.scale.set(escalaActual, escalaActual, escalaActual);
                nuevoObjeto.userData = { precio: precioActual, tipo: modoConstruccion, url3D: urlActual, textura: texturaActual, nombre: nombreActual, escala: escalaActual, categoria: categoriaActual };
                
                scene.add(nuevoObjeto);
                objetosInteractuables.push(nuevoObjeto);
                
                if (esPiezaTecho(nuevoObjeto)) {
                    techoActivo = true;
                    pisoActivo = 0;
                }

                recalcularTamanoTerreno(); 
                actualizarPresupuesto(precioActual);
                guardarEscenaLocal();
                dispararAutoGuardado();
                actualizarEstadoBotones(); 
                calcularYMostrarPerimetro();
            }
        }
    });

    const btnGuardarModelo = document.getElementById('btn-guardar-modelo');
    if (btnGuardarModelo) {
        btnGuardarModelo.addEventListener('click', async (e) => {
            e.preventDefault();
            
            if (objetosInteractuables.length <= 1) {
                proyectoCargadoId = null;
                proyectoCargadoNombre = "";
                await DialogoUI.alert("La escena está vacía. Añade elementos antes de guardar.");
                return;
            }
            
            let guardarComoPrefabricada = false;
            if (typeof window.esAdminGlobal !== 'undefined' && window.esAdminGlobal) {
                guardarComoPrefabricada = await DialogoUI.confirm(
                    "Eres Administrador.\n\n¿Deseas guardar este modelo en el catálogo público de 'Casas Prefabricadas'?\n\n(Aceptar = Catálogo Público | Cancelar = Tu Proyecto Personal)"
                );
            }
            
            const resultado = await procesarGuardado(
                objetosInteractuables, camera, controles, costoTotal, scene, renderer, 
                proyectoCargadoId, proyectoCargadoNombre, proyectoCargadoDescripcion, guardarComoPrefabricada // --- SE AÑADE LA DESCRIPCIÓN ---
            );
            
            if (resultado && resultado.exito) {
                proyectoCargadoId = resultado.id;
                proyectoCargadoNombre = resultado.nombre;
                
                // --- NUEVO: Actualizamos la descripción si el administrador agregó una nueva en el prompt ---
                if (resultado.descripcion !== undefined) {
                    proyectoCargadoDescripcion = resultado.descripcion;
                    localStorage.setItem('proyecto_hc_descripcion', proyectoCargadoDescripcion);
                }
                
                actualizarEstadoBotones(); 
                actualizarNombreInterfaz(proyectoCargadoNombre);
            }
        });
    }

    const btnGuardarCopia = document.getElementById('btn-guardar-copia');
    if (btnGuardarCopia) {
        btnGuardarCopia.addEventListener('click', async (e) => {
            e.preventDefault();
            
            if (!objetosInteractuables || objetosInteractuables.length <= 1) {
                proyectoCargadoId = null;
                proyectoCargadoNombre = "";
                await DialogoUI.alert("La escena está vacía. Añade elementos antes de guardar.");
                return;
            }

            if (!proyectoCargadoId) {
                await DialogoUI.alert("Actualmente no estás en un diseño guardado. Utiliza el botón 'Guardar Modelo' estándar.");
                return;
            }

            const confirmacion = await DialogoUI.confirm(`Te encuentras actualmente en el modelo "${proyectoCargadoNombre}".\n\n¿Deseas guardar el estado actual como un diseño completamente nuevo?`);
            if (!confirmacion) return;

            const nuevoNombre = await DialogoUI.prompt("Ingresa un nombre para el nuevo modelo:", `Copia de ${proyectoCargadoNombre}`);
            if (!nuevoNombre) return;

            let capturaBase64 = null;
            if (typeof scene !== 'undefined' && typeof renderer !== 'undefined') {
                renderer.render(scene, camera); 
                capturaBase64 = renderer.domElement.toDataURL("image/jpeg", 0.6);
            }

            const datosEscena = [];
            for (let i = 1; i < objetosInteractuables.length; i++) {
                const obj = objetosInteractuables[i];
                datosEscena.push({
                    posX: obj.position.x, posY: obj.position.y, posZ: obj.position.z,
                    rotY: obj.rotation.y, escalaX: obj.scale.x, escalaY: obj.scale.y, escalaZ: obj.scale.z,
                    precio: obj.userData.precio || 0, tipo: obj.userData.tipo || "material",
                    url3D: obj.userData.url3D || null, textura: obj.userData.textura || "concreto",
                    nombre: obj.userData.nombre || "Bloque"
                });
            }

            const payload = {
                proyecto_id: null, 
                nombre_proyecto: nuevoNombre,
                descripcion: proyectoCargadoDescripcion, // --- NUEVO: Conservar descripción en las copias
                costo_total: costoTotal,
                datos_escena: datosEscena,
                datos_camara: {
                    posX: camera.position.x, posY: camera.position.y, posZ: camera.position.z,
                    targetX: controles.target.x, targetY: controles.target.y, targetZ: controles.target.z
                },
                captura_base64: capturaBase64 
            };

            try {
                const response = await fetch('/api/guardar-diseno/', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRFToken': typeof obtenerCookieCSRF === 'function' ? obtenerCookieCSRF('csrftoken') : ''
                    },
                    body: JSON.stringify(payload)
                });

                const data = await response.json();
                
                if (response.ok && data.estado === 'exito') {
                    await DialogoUI.alert("¡Diseño almacenado exitosamente como nueva copia!");
                    
                    const cambiarNuevo = await DialogoUI.confirm(`¿Deseas ingresar al nuevo modelo "${nuevoNombre}" para seguir editándolo?\n\n(Haz clic en "Cancelar" para mantenerte trabajando en el diseño original "${proyectoCargadoNombre}")`);
                    
                    if (cambiarNuevo) {
                        proyectoCargadoId = data.id;
                        proyectoCargadoNombre = nuevoNombre;
                        actualizarEstadoBotones();
                        actualizarNombreInterfaz(proyectoCargadoNombre);
                    } 
                } else {
                    await DialogoUI.alert("Error al guardar la copia: " + data.mensaje);
                }
            } catch (err) {
                console.error("Error de red al guardar la copia:", err);
            }
        });
    }
    
    const btnBorrarTodo = document.getElementById('btn-borrar-todo');
    if (btnBorrarTodo) {
        btnBorrarTodo.addEventListener('click', async () => {
            const seguro = await DialogoUI.confirm("¿Estás seguro de que deseas borrar todo el diseño? Esta acción no se puede deshacer.");
            if (seguro) {
                restaurarResaltado();
                if (tooltip) tooltip.style.display = 'none';
                for (let i = objetosInteractuables.length - 1; i > 0; i--) scene.remove(objetosInteractuables[i]);
                objetosInteractuables.length = 1; 
                
                pisoActivo = 0;
                techoActivo = false;
                limpiarGrupoTecho();

                costoTotal = 0;
                if (uiTotal) uiTotal.textContent = '$0';
                actualizarListaUI();
                
                limpiarSesion3D(); 

                proyectoCargadoId = null;
                proyectoCargadoNombre = "";
                proyectoCargadoDescripcion = "";
                actualizarNombreInterfaz("");

                cambiarTamanoTerreno(1000);

                camera.position.set(500, 800, 1300);
                controles.target.set(0, 0, 0);
                controles.update();
                
                actualizarEstadoBotones();

                if (typeof window.calcularYMostrarPerimetro === 'function') {
                    window.calcularYMostrarPerimetro();
                }
            }
        });
    }

    const btnMisModelos = document.getElementById('btn-mis-modelos');
    if (btnMisModelos) {
        btnMisModelos.addEventListener('click', (e) => {
            e.preventDefault();
            // --- NUEVO: Se actualiza el callback en btnMisModelos para aceptar descProyecto ---
            cargarDisenosUsuario(scene, objetosInteractuables, camera, controles, (nuevoCosto, idProyecto, nombreProyecto, descProyecto) => {
                costoTotal = nuevoCosto; 
                proyectoCargadoId = idProyecto;       
                proyectoCargadoNombre = nombreProyecto; 
                proyectoCargadoDescripcion = descProyecto || "";
                pisoActivo = 0;
                
                if (uiTotal) uiTotal.textContent = `$${new Intl.NumberFormat('es-CL').format(costoTotal)}`;
                actualizarListaUI();       
                recalcularTamanoTerreno(); 
                actualizarEstadoBotones();
                actualizarNombreInterfaz(proyectoCargadoNombre);
                
                if (proyectoCargadoId) localStorage.setItem('proyecto_hc_id', proyectoCargadoId);
                if (proyectoCargadoNombre) localStorage.setItem('proyecto_hc_nombre', proyectoCargadoNombre);
                localStorage.setItem('proyecto_hc_descripcion', proyectoCargadoDescripcion);

                if (typeof calcularYMostrarPerimetro === 'function') calcularYMostrarPerimetro();
            });
        });
    }

    const btnDetalle = document.getElementById('btn-detalle-materiales');
    const contenedorLista = document.getElementById('lista-objetos-container');
    const iconoDetalle = document.getElementById('icono-detalle');

    if (btnDetalle && contenedorLista) {
        contenedorLista.style.display = 'none';
        if (iconoDetalle) iconoDetalle.textContent = '▶';

        btnDetalle.addEventListener('click', () => {
            if (contenedorLista.style.display === 'none' || contenedorLista.style.display === '') {
                contenedorLista.style.display = 'block'; 
                if (iconoDetalle) iconoDetalle.textContent = '▼'; 
            } else {
                contenedorLista.style.display = 'none'; 
                if (iconoDetalle) iconoDetalle.textContent = '▶'; 
            }
        });
    }

    const mapaCategoriasMateriales = window.mapaCategoriasMateriales || {};

    function obtenerCalculoDimensiones() {
        const cajaTotal = new THREE.Box3();
        let hayElementos = false;

        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            if (!obj || !obj.userData) continue;

            let cat = obj.userData.categoria || '';
            const tipo = obj.userData.tipo || '';
            const nombre = (obj.userData.nombre || '').toLowerCase();

            if (!cat && obj.userData.nombre) {
                const mapa = window.mapaCategoriasMateriales || {};
                cat = mapa[obj.userData.nombre] || mapa[nombre] || '';
                if (cat) obj.userData.categoria = cat;
            }

            const catLower = (cat || '').toLowerCase();
            const esModulo = catLower === 'modulo_prehecho' || tipo === 'habitacion';
            const esEstructura = catLower === 'estructura' ||
                catLower.includes('muro') || catLower.includes('piso') || catLower.includes('techo') ||
                nombre.includes('muro') || nombre.includes('piso') || nombre.includes('pared') ||
                nombre.includes('wall') || nombre.includes('doorway') || nombre.includes('paneling') || 
                nombre.includes('stairs') || nombre.includes('floor') || nombre.includes('escalera') ||
                nombre.includes('puerta') || nombre.includes('ventana') || nombre.includes('window');

            if (esEstructura || esModulo) {
                cajaTotal.expandByObject(obj);
                hayElementos = true;
            }
        }

        if (!hayElementos) return { perimetro: "0.00", area: "0.00" };

        const anchoMundo = cajaTotal.max.x - cajaTotal.min.x;
        const largoMundo = cajaTotal.max.z - cajaTotal.min.z;
        const anchoMetros = anchoMundo / 50;
        const largoMetros = largoMundo / 50;
        const area = anchoMetros * largoMetros;
        const perimetro = (anchoMetros * 2) + (largoMetros * 2);

        return { perimetro: perimetro.toFixed(2), area: area.toFixed(2) };
    }
    window.obtenerCalculoDimensiones = obtenerCalculoDimensiones;

    function calcularYMostrarPerimetro() {
        const { perimetro, area } = obtenerCalculoDimensiones(); 
        const elPerimetro = document.getElementById('val-perimetro');
        const elArea = document.getElementById('val-area');
        
        if (elPerimetro) elPerimetro.textContent = perimetro;
        if (elArea) elArea.textContent = area;

        const tabDimensiones = document.getElementById('tab-dimensiones');
        if (tabDimensiones && (!elPerimetro || !elArea)) {
            const parrafoInfo = tabDimensiones.querySelector('p.texto-placeholder') || tabDimensiones.querySelector('p');
            if (parrafoInfo) {
                parrafoInfo.innerHTML = `
                    <strong>Perímetro Exterior:</strong> <span style="color: #e67e22;">${perimetro}</span> metros.<br><br>
                    <strong>Área Construida:</strong> <span>${area}</span> m&sup2;.
                `;
                parrafoInfo.classList.remove('texto-placeholder');
            }
        }
        actualizarCotasVisuales();
        actualizarVisibilidadPisos();
    }
    window.calcularYMostrarPerimetro = calcularYMostrarPerimetro;

    const btnModoOscuro = document.getElementById('btn-modo-oscuro');
    const body = document.body;

    if (esModoOscuro) {
        body.classList.add('tema-oscuro');
        if (btnModoOscuro) btnModoOscuro.textContent = '☀️';
    }

    if (btnModoOscuro) {
        btnModoOscuro.addEventListener('click', () => {
            body.classList.toggle('tema-oscuro');
            
            if (body.classList.contains('tema-oscuro')) {
                localStorage.setItem('modo-oscuro', 'activado');
                btnModoOscuro.textContent = '☀️';
            } else {
                localStorage.setItem('modo-oscuro', 'desactivado');
                btnModoOscuro.textContent = '🌙';
            }
        });
    }

    const displayNombre = document.getElementById('display-nombre-proyecto');
    if (displayNombre) {
        displayNombre.addEventListener('paste', (e) => {
            e.preventDefault();
            let textoLimpio = (e.clipboardData || window.clipboardData).getData('text');
            document.execCommand('insertText', false, textoLimpio);
        });

        const guardarNombreEditado = () => {
            let nuevoNombre = displayNombre.innerText.trim();
            nuevoNombre = nuevoNombre.replace(/[<>]/g, ''); 
            
            if (nuevoNombre.length > 50) {
                nuevoNombre = nuevoNombre.substring(0, 50);
            }
            if (nuevoNombre === "") {
                nuevoNombre = "Nuevo Proyecto";
            }
            displayNombre.innerText = nuevoNombre;
            
            if (typeof proyectoCargadoNombre !== 'undefined') {
                proyectoCargadoNombre = nuevoNombre;
            }
            localStorage.setItem('proyecto_hc_nombre', nuevoNombre);

            if (typeof proyectoCargadoId !== 'undefined' && proyectoCargadoId !== null) {
                if (typeof dispararAutoGuardado === 'function') {
                    dispararAutoGuardado();
                } else {
                    const btnGuardar = document.getElementById('btn-guardar-modelo');
                    if (btnGuardar) btnGuardar.click();
                }
            }
        };

        displayNombre.addEventListener('blur', guardarNombreEditado);
        displayNombre.addEventListener('keydown', (e) => {
            if (displayNombre.innerText.length >= 50 && e.key !== 'Backspace' && e.key !== 'Delete' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
            }
            if (e.key === 'Enter') {
                e.preventDefault(); 
                displayNombre.blur(); 
            }
        });
    }

    const tutorialCompletado = localStorage.getItem('tutorial_homecount_v1');
    if (!tutorialCompletado) {
        setTimeout(iniciarTutorialInteractivo, 1000);
    }

    function iniciarTutorialInteractivo() {
        const driver = window.driver.js.driver;
        const driverObj = driver({
            showProgress: true,
            allowClose: false,
            doneBtnText: '¡Comenzar!',
            nextBtnText: 'Siguiente',
            prevBtnText: 'Atrás',
            onDestroyStarted: () => {
                if (!driverObj.hasNextStep() || DialogoUI.confirm("¿Seguro que deseas omitir el tutorial?")) {
                    localStorage.setItem('tutorial_homecount_v1', 'true');
                    driverObj.destroy();
                }
            },
            steps: [
                { element: 'body', popover: { title: '¡Bienvenido al Simulador 3D HouseCount!', description: 'A continuación te daremos un breve recorrido por las herramientas principales para que aprendas a diseñar y presupuestar tu proyecto.', side: 'center', align: 'center' } },
                { element: '.panel-superior-derecho', popover: { title: 'Herramientas del Proyecto', description: 'Limpia la escena, guarda tu progreso, accede a tus diseños previos o genera el informe técnico desde este panel.', side: 'right', align: 'start' } },
                { element: '#btn-toggle-panel-der', popover: { title: 'Panel de Dimensiones', description: 'Haz clic aquí para desplegar u ocultar el panel con el cálculo de áreas, perímetros y el sumario de materiales.', side: 'right', align: 'start' } },
                { element: '.panel-instrucciones', popover: { title: 'Controles y Ayuda', description: 'Aquí siempre podrás ver los atajos de teclado para moverte por el entorno 3D. Usa el botón ❓ si necesitas repetir este tutorial.', side: 'top', align: 'start' } },
                { element: '.presupuesto-total', popover: { title: 'Presupuesto en Tiempo Real', description: 'Controla tu inversión. El costo total se actualizará instantáneamente cada vez que agregues o quites elementos de tu diseño.', side: 'left', align: 'center' } },
                { element: '#zona-menu-inferior', popover: { title: 'Catálogo de Construcción', description: 'Navega por las categorías para seleccionar materiales de construcción, muebles o habitaciones completas listas para insertar.', side: 'top', align: 'center' } }
            ]
        });

        driverObj.drive();
    }

    window.repetirTutorial = function() {
        localStorage.removeItem('tutorial_homecount_v1');
        
        if (typeof iniciarTutorialInteractivo === 'function') {
            iniciarTutorialInteractivo();
        } else {
            console.error("La función del tutorial no está disponible.");
        }
    };

    function obtenerDatosInforme() {
        const dim = obtenerCalculoDimensiones();
        const conteo = {};
        let totalPiezas = 0;

        for (let i = 1; i < objetosInteractuables.length; i++) {
            const obj = objetosInteractuables[i];
            if (!obj || !obj.userData) continue;

            totalPiezas++;
            const nombre = obj.userData.nombre || (obj.userData.tipo === 'habitacion' ? 'Módulo Habitacional' : 'Material');
            const precio = Number(obj.userData.precio) || 0;
            let categoria = obj.userData.categoria || '';

            if (!categoria && mapaCategoriasMateriales[nombre]) categoria = mapaCategoriasMateriales[nombre];
            if (!categoria) categoria = obj.userData.tipo === 'habitacion' ? 'Módulos Prehechos' : 'General';

            if (!conteo[nombre]) {
                conteo[nombre] = { nombre: nombre, categoria: categoria, tipo: obj.userData.tipo || 'material', cantidad: 0, precioUnitario: precio, subtotal: 0 };
            }
            conteo[nombre].cantidad += 1;
            conteo[nombre].subtotal += precio;
        }

        const ahora = new Date();
        const fechaFormateada = ahora.toLocaleDateString('es-CL', { day: '2-digit', month: 'long', year: 'numeric' });
        const horaFormateada = ahora.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
        const folio = 'HC-' + ahora.getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);

        let imagenCaptura = "";
        if (typeof renderer !== 'undefined') {
            imagenCaptura = renderer.domElement.toDataURL("image/jpeg", 0.8);
        }

        return {
            folio: folio, fecha: `${fechaFormateada}, ${horaFormateada} hrs`,
            perimetro: dim.perimetro, area: dim.area, costoTotal: costoTotal,
            totalPiezas: totalPiezas, items: Object.values(conteo),
            imagenProyecto: imagenCaptura
        };
    }

    function actualizarColores3D(oscuro) {
        if (typeof renderer !== 'undefined') {
            renderer.setClearColor(oscuro ? 0x1a1a1a : 0xe0e0e0, 1);
        }
        if (typeof gridHelper !== 'undefined' && gridHelper.material) {
            gridHelper.material.color.setHex(oscuro ? 0x777777 : 0x888888);
        }
    }

    actualizarColores3D(esModoOscuro);

    const observerModoOscuro = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.attributeName === 'class') {
                const ahoraEsOscuro = document.body.classList.contains('tema-oscuro');
                if (ahoraEsOscuro !== esModoOscuro) {
                    esModoOscuro = ahoraEsOscuro;
                    actualizarColores3D(esModoOscuro);

                    if (typeof cambiarTamanoTerreno === 'function') cambiarTamanoTerreno(tamanoTerreno);
                    if (typeof actualizarCotasVisuales === 'function') actualizarCotasVisuales();
                    if (typeof actualizarTechoVisual === 'function') actualizarTechoVisual();
                }
            }
        });
    });

    observerModoOscuro.observe(document.body, { attributes: true });

    function generarHTMLInforme(datos, paraPDF = false) {
        const formatear = (valor) => new Intl.NumberFormat('es-CL').format(valor);
        const filasTabla = datos.items.map((item, idx) => {
            const esEstructura = item.categoria.toLowerCase() === 'estructura';
            const esModulo = item.tipo === 'habitacion' || item.categoria === 'modulo_prehecho';
            const badgeClass = esEstructura ? 'badge-estructura' : (esModulo ? 'badge-modulo' : 'badge-general');

            return `
                <tr>
                    <td style="text-align: center; color: #64748b;">${idx + 1}</td>
                    <td><strong>${item.nombre}</strong></td>
                    <td><span class="badge ${badgeClass}">${item.categoria}</span></td>
                    <td class="td-num"><strong>${item.cantidad}</strong></td>
                    <td class="td-num">$${formatear(item.precioUnitario)}</td>
                    <td class="td-num" style="color: #2c3e50; font-weight: 700;">$${formatear(item.subtotal)}</td>
                </tr>`;
        }).join('');

        const bloqueImagen = datos.imagenProyecto 
            ? `<div style="height: 250px; text-align: center; margin-bottom: 15px;">
                 <img src="${datos.imagenProyecto}" alt="Vista 3D del Proyecto" style="max-width: 100%; height: 100%; object-fit: contain; border-radius: 8px; border: 1px solid #cbd5e1; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">
               </div>` 
            : '';

        return `<!DOCTYPE html>
        <html lang="es">
        <head>
        <meta charset="UTF-8"><title>Informe de Construcción</title>
        <style>
            body { font-family: 'Segoe UI', sans-serif; color: #1e293b; padding: ${paraPDF ? '12px' : '32px 24px'}; line-height: 1.4; }
            .informe-wrapper { max-width: 800px; margin: 0 auto; }
            
            .header-informe { display: flex; justify-content: space-between; border-bottom: 3px solid #e67e22; padding-bottom: 12px; margin-bottom: 15px; }
            .logo-box h1 { margin: 0; color: #2c3e50; font-size: 22px; } .logo-box h1 span { color: #e67e22; }
            .meta-folio { font-size: 13px; font-weight: bold; color: #e67e22; }
            
            .bloque-resumen { display: flex; justify-content: space-between; margin-bottom: 15px; font-size: 13px; padding: 10px 15px; background: #f8fafc; border-radius: 6px; border: 1px solid #e2e8f0; }
            
            table.tabla-informe { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 11px; page-break-inside: auto; }
            table.tabla-informe th { background: #f1f5f9; text-align: left; padding: 7px; border-bottom: 2px solid #cbd5e1; }
            table.tabla-informe td { padding: 7px; border-bottom: 1px solid #f1f5f9; }
            tr { page-break-inside: avoid; page-break-after: auto; }
            .td-num { text-align: right; }
            
            .badge { font-size: 9px; padding: 2px 6px; border-radius: 10px; font-weight: bold; }
            .badge-estructura { background: #ffedd5; color: #c2410c; }
            .badge-modulo { background: #e0e7ff; color: #4338ca; }
            .badge-general { background: #f1f5f9; color: #475569; }
            .fila-total td { background: #f8fafc; font-weight: bold; font-size: 12px; padding: 10px; }
        </style>
        </head>
        <body>
        <div class="informe-wrapper">
            <div class="header-informe">
                <div class="logo-box"><h1>HomeCount <span>Simulator</span></h1><p style="margin:4px 0 0 0; font-size: 11px;">Informe Técnico de Construcción</p></div>
                <div class="meta-box"><div class="meta-folio">FOLIO: ${datos.folio}</div><div style="font-size: 11px;">Fecha: ${datos.fecha}</div></div>
            </div>
            
            ${bloqueImagen}

            <div class="bloque-resumen">
                <div><strong>Perímetro:</strong> <span style="color:#e67e22">${datos.perimetro} m</span></div>
                <div><strong>Área:</strong> <span style="color:#2c3e50">${datos.area} m²</span></div>
                <div><strong>Costo:</strong> <span style="color:#27ae60">$${formatear(datos.costoTotal)} CLP</span></div>
            </div>

            <table class="tabla-informe">
                <thead><tr><th>#</th><th>Artículo</th><th>Categoría</th><th class="td-num">Cant.</th><th class="td-num">P. Unit.</th><th class="td-num">Subtotal</th></tr></thead>
                <tbody>
                    ${filasTabla}
                    <tr class="fila-total"><td colspan="3" align="right">Total (${datos.totalPiezas} piezas):</td><td class="td-num">${datos.totalPiezas}</td><td></td><td class="td-num" style="color: #27ae60;">$${formatear(datos.costoTotal)} CLP</td></tr>
                </tbody>
            </table>
        </div>
        </body>
        </html>`;
    }

    window.abrirModalInforme = function() {
        const datos = obtenerDatosInforme();
        if (datos.totalPiezas === 0) {
            if(typeof DialogoUI !== 'undefined') DialogoUI.alert("No hay elementos construidos para generar un informe.");
            else alert("No hay elementos construidos en la escena.");
            return;
        }
        const contenedorResumen = document.getElementById('resumen-modal-informe');
        if (contenedorResumen) {
            contenedorResumen.innerHTML = `
                <div class="resumen-item"><span class="resumen-label">Perímetro Exterior</span><span class="resumen-valor">${datos.perimetro} m</span></div>
                <div class="resumen-item"><span class="resumen-label">Área Construida</span><span class="resumen-valor">${datos.area} m²</span></div>
                <div class="resumen-item"><span class="resumen-label">Total Artículos</span><span class="resumen-valor">${datos.totalPiezas} piezas</span></div>
                <div class="resumen-item"><span class="resumen-label">Presupuesto</span><span class="resumen-valor valor-costo">$${new Intl.NumberFormat('es-CL').format(datos.costoTotal)}</span></div>
            `;
        }
        const modal = document.getElementById('modal-informe');
        if (modal) modal.style.display = 'flex';
    };

    window.cerrarModalInforme = function() {
        const modal = document.getElementById('modal-informe');
        if (modal) modal.style.display = 'none';
    };

    window.descargarInformePDF = function() {
        const datos = obtenerDatosInforme();
        if (datos.totalPiezas === 0) return;

        if (typeof html2pdf !== 'undefined') {
            const htmlString = generarHTMLInforme(datos, true);

            const btnPdf = document.querySelector('.btn-descarga-pdf strong');
            const textoOriginal = btnPdf ? btnPdf.textContent : '';
            if (btnPdf) btnPdf.textContent = 'Generando archivo PDF...';

            const opt = {
                margin: [10, 10, 15, 10], 
                filename: `Informe_Construccion_HomeCount_${datos.folio}.pdf`,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true, logging: false },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
                pagebreak: { mode: ['css', 'legacy'] } 
            };

            html2pdf().set(opt).from(htmlString).save()
                .then(() => {
                    if (btnPdf) btnPdf.textContent = textoOriginal;
                    cerrarModalInforme();
                })
                .catch(err => {
                    console.error("Error generando PDF:", err);
                    if (btnPdf) btnPdf.textContent = textoOriginal;
                    descargarInformeHTML();
                });
        } else {
            descargarInformeHTML();
        }
    };

    window.descargarInformeHTML = function() {
        const datos = obtenerDatosInforme();
        if (datos.totalPiezas === 0) return;
        const blob = new Blob([generarHTMLInforme(datos, false)], { type: 'text/html;charset=utf-8' });
        const enlace = document.createElement('a');
        enlace.href = URL.createObjectURL(blob);
        enlace.download = `Informe_HomeCount_${datos.folio}.html`;
        enlace.click();
        URL.revokeObjectURL(enlace.href);
        cerrarModalInforme();
    };

    window.imprimirInforme = function() {
        const datos = obtenerDatosInforme();
        if (datos.totalPiezas === 0) return;
        const ventana = window.open('', '_blank');
        if (ventana) {
            ventana.document.write(generarHTMLInforme(datos, false));
            ventana.document.close();
            ventana.focus();
            setTimeout(() => ventana.print(), 350);
        } else {
            if(typeof DialogoUI !== 'undefined') DialogoUI.alert("El navegador bloqueó la ventana emergente.");
        }
    };

    window.enviarInformeCorreo = function() {
        const datos = obtenerDatosInforme();
        if (datos.totalPiezas === 0) return;

        if (typeof html2pdf !== 'undefined') {
            const htmlString = generarHTMLInforme(datos, true);
            const btnCorreo = document.getElementById('btn-enviar-correo');
            const textoOriginal = btnCorreo.innerHTML;
            const modalInforme = document.querySelector('.modal-informe-overlay');
            
            const elementoNombre = document.querySelector('#display-nombre-proyecto strong');
            const nombreProyecto = elementoNombre ? elementoNombre.innerText : 'Mi Proyecto';
            
            btnCorreo.innerHTML = `<span class="icono-opcion">⏳</span><div class="texto-opcion"><strong>Enviando...</strong><small>Por favor espera</small></div>`;
            btnCorreo.disabled = true;
            btnCorreo.style.opacity = "0.7";

            const opt = {
                margin: [10, 10, 15, 10],
                filename: `Informe_Construccion_HomeCount_${datos.folio}.pdf`,
                image: { type: 'jpeg', quality: 0.98 },
                html2canvas: { scale: 2, useCORS: true, logging: false },
                jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
                pagebreak: { mode: ['css', 'legacy'] }
            };

            html2pdf().set(opt).from(htmlString).toPdf().get('pdf').then(function(pdfObj) {
                const pdfBlob = pdfObj.output('blob');
                
                const formData = new FormData();
                formData.append('informe_pdf', pdfBlob, opt.filename);
                formData.append('nombre_proyecto', nombreProyecto);

                fetch('/api/enviar-informe-correo/', {
                    method: 'POST',
                    headers: {
                        'X-CSRFToken': typeof obtenerCookieCSRF === 'function' ? obtenerCookieCSRF('csrftoken') : ''
                    },
                    body: formData
                })
                .then(response => response.json())
                .then(data => {
                    btnCorreo.innerHTML = textoOriginal;
                    btnCorreo.disabled = false;
                    btnCorreo.style.opacity = "1";

                    if (data.status === 'success') {
                        if (typeof cerrarModalInforme === 'function') cerrarModalInforme(); 
                        else if (modalInforme) modalInforme.style.display = 'none';
                        
                        if (typeof DialogoUI !== 'undefined') DialogoUI.alert("¡El informe ha sido enviado exitosamente a tu correo registrado!");
                    } else {
                        if (typeof DialogoUI !== 'undefined') DialogoUI.alert("Hubo un error: " + data.mensaje);
                    }
                })
                .catch(error => {
                    console.error("Error al enviar el informe:", error);
                    btnCorreo.innerHTML = textoOriginal;
                    btnCorreo.disabled = false;
                    btnCorreo.style.opacity = "1";
                    
                    if (typeof DialogoUI !== 'undefined') DialogoUI.alert("Error de conexión al enviar el correo.");
                });
            });
        } else {
            if (typeof DialogoUI !== 'undefined') DialogoUI.alert("El generador de PDF no está cargado.");
        }
    };

    const modalInformeEl = document.getElementById('modal-informe');
    if (modalInformeEl) {
        modalInformeEl.addEventListener('click', (e) => {
            if (e.target === modalInformeEl) cerrarModalInforme();
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') cerrarModalInforme();
    });
    
    function animar() {
        requestAnimationFrame(animar);
        controles.update(); 
        renderer.render(scene, camera);
    }
    
    animar();
    
    window.cambiarTab = function(tabId, elementoBoton) {
        const contenidos = document.querySelectorAll('.contenido-tab');
        contenidos.forEach(contenido => {
            contenido.style.display = 'none';
        });
        const botones = document.querySelectorAll('.btn-tab');
        botones.forEach(boton => {
            boton.classList.remove('activo');
        });
        const tabSeleccionado = document.getElementById(tabId);
        if (tabSeleccionado) {
            tabSeleccionado.style.display = 'block';
        }
        if (elementoBoton) {
            elementoBoton.classList.add('activo');
        }
    };
});

document.addEventListener('DOMContentLoaded', () => {
    const btnAcciones = document.getElementById('btn-toggle-acciones-movil');
    const listaAcciones = document.getElementById('contenedor-acciones-superiores');
    const panelDerecho = document.querySelector('.panel-superior-derecho');
    const btnDetalles = document.getElementById('btn-toggle-panel-der');

    if (!btnAcciones || !listaAcciones) return;

    const cerrarAcciones = () => {
        listaAcciones.classList.remove('abierto');
        btnAcciones.classList.remove('activo');
        btnAcciones.textContent = '⚙️ Acciones ▾';
    };

    btnAcciones.addEventListener('click', (e) => {
        e.stopPropagation();
        const abierto = listaAcciones.classList.toggle('abierto');
        btnAcciones.classList.toggle('activo', abierto);
        btnAcciones.textContent = abierto ? '⚙️ Acciones ▴' : '⚙️ Acciones ▾';

        // Si se abre Acciones, retrae Detalles para no superponerlos
        if (abierto && panelDerecho && !panelDerecho.classList.contains('colapsado')) {
            panelDerecho.classList.add('colapsado');
            if (btnDetalles) btnDetalles.textContent = '▼ Mostrar Detalles';
        }
    });

    // Si se abre Detalles, cierra Acciones
    if (btnDetalles) {
        btnDetalles.addEventListener('click', cerrarAcciones);
    }

    // Cerrar al seleccionar una acción o tocar fuera
    listaAcciones.addEventListener('click', cerrarAcciones);
    document.addEventListener('click', (e) => {
        if (!listaAcciones.contains(e.target) && !btnAcciones.contains(e.target)) {
            cerrarAcciones();
        }
    });
});