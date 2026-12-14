async function procesarGuardado(objetos, camera, controles, costoTotal, miEscena, miRenderer, proyectoId = null, proyectoNombre = "", proyectoDescripcion = "", guardarComoPublico = false) { // Valida la escena, arma el JSON/captura y envía el diseño al backend para crear o actualizar
    if (!objetos || objetos.length <= 1) { // Verifica que haya al menos un elemento construido además del plano base
        await DialogoUI.alert("La escena está vacía. Añade elementos antes de guardar."); // Advierte al usuario que no hay nada que guardar
        return { exito: false }; // Aborta el guardado retornando estado fallido
    }

    let nombreProyecto = proyectoNombre; // Toma el nombre actual del proyecto como valor inicial
    const esAdmin = typeof window.esAdminGlobal !== 'undefined' && window.esAdminGlobal; // Comprueba si el usuario actual tiene rol de administrador

    if (proyectoId) { // Si el proyecto ya existe en la base de datos (tiene ID)
        const tipoDiseno = esAdmin ? "del catálogo público" : "personal"; // Ajusta el texto de confirmación según el tipo de diseño
        const confirmarActualizacion = await DialogoUI.confirm(`Actualmente estás editando el diseño ${tipoDiseno} "${proyectoNombre}".\n\n¿Deseas sobrescribir los cambios?`); // Pide confirmación antes de sobrescribir
        if (!confirmarActualizacion) return { exito: false }; // Cancela la operación si el usuario rechaza sobrescribir
    } else { // Si es un diseño nuevo sin ID en la base de datos
        if (!nombreProyecto || nombreProyecto.trim() === "Nuevo Proyecto" || nombreProyecto.trim() === "") { // Verifica si aún no se le asignó un nombre personalizado
            nombreProyecto = await DialogoUI.prompt("Nombre para este nuevo proyecto:"); // Solicita el nombre mediante el modal personalizado
            if (!nombreProyecto) return { exito: false }; // Cancela si el usuario cerró o dejó vacío el prompt
            
            if (typeof actualizarNombreInterfaz === 'function') { // Comprueba si existe la función global que actualiza el título en pantalla
                actualizarNombreInterfaz(nombreProyecto); // Refleja el nuevo nombre en la interfaz superior
            }
        }
    }

    // Usar la descripción existente por defecto para no borrarla al actualizar
    let descripcionPrefabricada = proyectoDescripcion; // Mantiene la descripción previa para no perderla en actualizaciones

    // Solo pedimos descripción nueva si es un modelo NUEVO y se guardará como público
    if (esAdmin && !proyectoId && guardarComoPublico) { // Pide descripción únicamente cuando un admin crea una casa prefabricada nueva
        const nuevaDesc = await DialogoUI.prompt( // Abre el modal en modo texto largo (textarea)
            "Ingresa una descripción para el catálogo público (Opcional):", 
            "Ej: Casa compacta de 2 habitaciones...",
            true
        );
        if (nuevaDesc === null) return { exito: false }; // Cancela si el prompt devolvió null
        descripcionPrefabricada = nuevaDesc; // Guarda la descripción ingresada
    }

    let capturaBase64 = null; // Almacenará la imagen en miniatura de la escena 3D
    if (miEscena && miRenderer) { // Verifica que el renderizador y la escena estén disponibles
        miRenderer.render(miEscena, camera); // Fuerza un renderizado actualizado antes de tomar la foto
        capturaBase64 = miRenderer.domElement.toDataURL("image/png"); // Convierte el canvas WebGL en una cadena PNG Base64
    }

    const datosEscena = []; // Arreglo donde se serializarán todos los objetos 3D construidos
    for (let i = 1; i < objetos.length; i++) { // Recorre desde índice 1 para omitir el plano invisible del suelo
        const obj = objetos[i]; // Obtiene el objeto 3D actual
        datosEscena.push({ // Extrae posición, rotación, escala y metadatos para reconstruirlo luego
            posX: obj.position.x, posY: obj.position.y, posZ: obj.position.z, // Coordenadas espaciales en el mundo 3D
            rotY: obj.rotation.y, escalaX: obj.scale.x, escalaY: obj.scale.y, escalaZ: obj.scale.z, // Orientación y dimensiones escaladas
            precio: obj.userData.precio || 0, tipo: obj.userData.tipo || "material", // Precio unitario y tipo de elemento
            url3D: obj.userData.url3D || null, textura: obj.userData.textura || "concreto", // Ruta de modelo GLTF o textura básica
            nombre: obj.userData.nombre || "Bloque" // Nombre visible del elemento
        });
    }

    const payload = { // Objeto JSON completo que se enviará al endpoint de Django
        proyecto_id: proyectoId, // ID existente para actualizar o null para crear
        nombre_proyecto: nombreProyecto, // Nombre del diseño
        descripcion: descripcionPrefabricada, // Descripción del proyecto
        costo_total: costoTotal, // Presupuesto total calculado
        datos_escena: datosEscena, // Lista serializada de bloques y modelos 3D
        datos_camara: { // Estado actual de la cámara para restaurar la misma vista al abrir
            posX: camera.position.x, posY: camera.position.y, posZ: camera.position.z, // Posición de la cámara
            targetX: controles.target.x, targetY: controles.target.y, targetZ: controles.target.z // Punto hacia donde mira la cámara
        },
        captura_base64: capturaBase64, // Imagen miniatura en Base64
        es_prefabricada: guardarComoPublico // Bandera que indica a Django si va a CasaPrefabricada o Proyecto3D
    };

    try { // Envía la petición HTTP POST al backend
        const response = await fetch('/api/guardar-diseno/', { // Llama al endpoint de guardado en Django
            method: 'POST', // Usa método POST para enviar el JSON
            headers: { // Define cabeceras de tipo de contenido y protección CSRF
                'Content-Type': 'application/json',
                'X-CSRFToken': typeof obtenerCookieCSRF === 'function' ? obtenerCookieCSRF('csrftoken') : ''
            },
            body: JSON.stringify(payload) // Serializa el objeto payload a cadena JSON
        });

        const data = await response.json(); // Parsea la respuesta JSON del servidor
        if (response.ok && data.estado === 'exito') { // Comprueba que el guardado haya sido exitoso
            await DialogoUI.alert("¡Diseño guardado con éxito!"); // Notifica éxito al usuario
            return { exito: true, id: data.id, nombre: nombreProyecto }; // Devuelve los datos confirmados para actualizar el estado local
        } else { // Maneja errores lógicos devueltos por el backend
            await DialogoUI.alert("Error al guardar: " + data.mensaje); // Muestra el mensaje de error
            return { exito: false }; // Indica fallo en la operación
        }
    } catch (err) { // Captura errores de red o caídas de conexión
        console.error("Error de red al guardar:", err); // Registra el fallo en consola
        return { exito: false }; // Retorna estado fallido
    }
}

// --- 2. FUNCIÓN PARA OBTENER DISEÑOS Y DIBUJAR TARJETAS ---
async function cargarDisenosUsuario(scene, objetos, camera, controles, callbackActualizarUI) { // Consulta diseños guardados (o prefabricadas si es admin) y los muestra en un modal de tarjetas
    try {
        // 1. Determinar el rol y la URL a consultar
        const esAdmin = typeof window.esAdminGlobal !== 'undefined' && window.esAdminGlobal; // Detecta si el usuario activo es administrador
        const urlFetch = esAdmin ? '/api/obtener-casas-prefabricadas/' : '/api/obtener-disenos/'; // Elige el endpoint correspondiente según rol

        // 2. Realizar la petición
        const response = await fetch(urlFetch); // Solicita el listado de diseños a Django
        const data = await response.json(); // Convierte la respuesta a JSON

        // 3. Validar si hay resultados
        if (!response.ok || !data.disenos || data.disenos.length === 0) { // Verifica si la lista viene vacía o falló
            const mensajeVacio = esAdmin 
                ? "Aún no hay casas prefabricadas registradas en el catálogo." 
                : "Aún no tienes proyectos guardados."; // Selecciona el aviso apropiado según rol
            await DialogoUI.alert(mensajeVacio); // Informa al usuario que no hay diseños para mostrar
            return; // Detiene la apertura del modal
        }

        const modal = document.getElementById('modal-mis-disenos'); // Contenedor del modal de galería
        const grid = document.getElementById('grid-disenos'); // Cuadrícula interna donde van las tarjetas
        grid.innerHTML = ''; // Limpia tarjetas cargadas anteriormente

        modal.style.position = 'fixed'; // Fija el modal sobre la pantalla
        modal.style.zIndex = '999999'; // Lo posiciona por encima del lienzo 3D y paneles
        modal.style.pointerEvents = 'auto'; // Asegura que reciba clics normalmente

        // 4. Dibujar las tarjetas
        data.disenos.forEach(proyecto => { // Recorre cada proyecto recibido y construye su tarjeta HTML
            const card = document.createElement('div'); // Crea el contenedor de la tarjeta
            card.className = 'tarjeta-diseno'; // Aplica clase CSS de tarjeta
            
            card.style.cursor = 'pointer'; // Muestra cursor de selección
            card.style.pointerEvents = 'auto'; // Habilita clics sobre la tarjeta
            card.style.position = 'relative'; // Permite posicionar elementos absolutos como el botón eliminar
            card.style.zIndex = '1000000'; // Asegura interactividad por encima del overlay

            const timestamp = new Date().getTime(); // Genera marca de tiempo para evitar caché vieja del navegador en la miniatura
            const imgUrl = proyecto.imagen_url 
                ? `${proyecto.imagen_url}?v=${timestamp}` 
                : 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='; // Usa la captura con anti-caché o un GIF transparente de respaldo
            const precioFormateado = Number(proyecto.costo_total).toLocaleString('es-CL'); // Formatea el costo en pesos chilenos

            // El botón de eliminar solo lo mostramos para los diseños personales de un usuario normal
            const botonEliminar = !esAdmin 
                ? `<div class="btn-eliminar-diseno" title="Eliminar diseño">🗑️</div>` 
                : ''; // Oculta el botón de borrado en vista de administrador

            // Si es admin mostramos "Catálogo Público" o el metraje, si es usuario mostramos la fecha
            const subtitulo = esAdmin 
                ? (proyecto.area_cuadrada ? `📐 ${proyecto.area_cuadrada} m²` : '🏠 Catálogo Público') 
                : `🗓 ${proyecto.fecha}`; // Define el dato secundario visible en la tarjeta

            card.innerHTML = `
                ${botonEliminar}
                <img src="${imgUrl}" alt="Diseño: ${proyecto.nombre}">
                <div class="tarjeta-info">
                    <h3>${proyecto.nombre}</h3>
                    <p>${subtitulo}</p>
                    <p class="precio-tarjeta">💰 $${precioFormateado}</p>
                </div>
            `; // Inserta la estructura visual completa de la tarjeta

            // Configurar el evento de eliminar solo si no es admin
            if (!esAdmin) { // Asigna lógica de eliminación únicamente a proyectos personales
                const btnEliminar = card.querySelector('.btn-eliminar-diseno'); // Obtiene el icono de papelera de esta tarjeta
                btnEliminar.onclick = async (e) => { // Maneja el clic en eliminar
                    e.stopPropagation(); // Evita que el clic dispare también la carga de la tarjeta
                    const confirmar = await DialogoUI.confirm(`¿Estás seguro de que deseas eliminar permanentemente el diseño "${proyecto.nombre}"?`); // Pide confirmación
                    if (confirmar) { // Si el usuario acepta borrar
                        await eliminarDisenoBD(proyecto.id, card); // Elimina el registro en BD y quita la tarjeta con animación
                        
                        // Limpiar variables si eliminó el diseño actual
                        if (typeof proyectoCargadoId !== 'undefined' && proyectoCargadoId === proyecto.id) { // Comprueba si el borrado era el diseño abierto actualmente
                            proyectoCargadoId = null; // Desvincula el ID cargado
                            proyectoCargadoNombre = ""; // Limpia el nombre en memoria
                            if (typeof actualizarNombreInterfaz === 'function') actualizarNombreInterfaz(""); // Restaura el título a "Nuevo Proyecto"
                        }
                    }
                };
            }

            // Evento para cargar el diseño al 3D
            card.onclick = (e) => { // Carga el proyecto elegido en el simulador 3D al hacer clic en la tarjeta
                e.stopPropagation(); // Evita propagación innecesaria del evento
                modal.style.display = 'none'; // Cierra el modal de galería
                localStorage.removeItem('proyecto_homecount'); // Borra respaldo local anterior para evitar conflictos
                localStorage.removeItem('camara_homecount'); // Borra cámara local anterior
                localStorage.setItem('proyecto_hc_id', proyecto.id); // Guarda el ID activo en localStorage
                localStorage.setItem('proyecto_hc_nombre', proyecto.nombre); // Guarda el nombre activo en localStorage
                
                // Indicamos globalmente si se cargó un modelo prefabricado (útil para la función de guardar)
                window.esPrefabricadaActiva = esAdmin; // Marca si el autoguardado debe apuntar a catálogo prefabricado

                ejecutarCargaEscena3D(proyecto, scene, objetos, camera, controles, callbackActualizarUI); // Reconstruye la escena 3D completa
            };

            grid.appendChild(card); // Añade la tarjeta construida a la cuadrícula del modal
        });

        modal.style.display = 'block'; // Hace visible el modal ya poblado

    } catch (err) { // Captura errores de red o de parseo
        console.error("Error al cargar la galería de proyectos:", err); // Registra el error en consola
    }
}
async function eliminarDisenoBD(proyectoId, tarjetaHtml) { // Envía la solicitud de eliminación al backend y anima la salida de la tarjeta
    try {
        const response = await fetch('/api/eliminar-diseno/', { // Llama al endpoint de borrado en Django
            method: 'POST', // Envía la solicitud por POST
            headers: { // Incluye formato JSON y token CSRF
                'Content-Type': 'application/json',
                'X-CSRFToken': obtenerCookieCSRF('csrftoken') 
            },
            body: JSON.stringify({ proyecto_id: proyectoId }) // Envía el ID del proyecto a eliminar
        });

        const data = await response.json(); // Lee la respuesta del servidor
        if (response.ok && data.estado === 'exito') { // Si se eliminó correctamente en la BD
            tarjetaHtml.style.transition = "all 0.3s"; // Configura animación suave de desaparición
            tarjetaHtml.style.opacity = "0"; // Desvanece la tarjeta
            tarjetaHtml.style.transform = "scale(0.8)"; // Reduce ligeramente su tamaño al salir
            setTimeout(() => tarjetaHtml.remove(), 300); // Remueve el nodo HTML al finalizar la animación
        } else { // Si el backend devolvió error
            await DialogoUI.alert("Error al eliminar: " + data.mensaje); // Muestra la causa del fallo
        }
    } catch (error) { // Captura fallos de conexión
        console.error("Error de red al eliminar:", error); // Registra el fallo en consola
    }
}

// --- 3. RECONSTRUCCIÓN 3D PARA SEGUIR EDITANDO ---
async function ejecutarCargaEscena3D(proyecto, scene, objetos, camera, controles, callbackActualizarUI) {
    let datosEscena = typeof proyecto.datos_escena === 'string' ? JSON.parse(proyecto.datos_escena) : proyecto.datos_escena;

    for (let i = objetos.length - 1; i >= 1; i--) {
        scene.remove(objetos[i]);
    }
    objetos.length = 1;
    let nuevoCostoTotal = 0;

    const loader = new THREE.GLTFLoader();
    const dracoLoader = new THREE.DRACOLoader();
    dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
    loader.setDRACOLoader(dracoLoader);

    const promesas = datosEscena.map((item) => {
        nuevoCostoTotal += Number(item.precio || 0);
        const escX = Number(item.escalaX ?? item.escala ?? 1.0) || 1.0;
        const escY = Number(item.escalaY ?? item.escala ?? escX) || 1.0;
        const escZ = Number(item.escalaZ ?? item.escala ?? escX) || 1.0;

        return new Promise((resolve) => {
            if (item.url3D) {
                loader.load(
                    item.url3D, 
                    (gltf) => {
                        const modelo = gltf.scene;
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
                    },
                    undefined,
                    (error) => { console.error("Error al cargar modelo:", error); resolve(); }
                );
            } else {
                const isHab = item.tipo === 'habitacion';
                const geo = new THREE.BoxGeometry(isHab ? 200 : 50, isHab ? 100 : 50, isHab ? 200 : 50);
                let colorBase = 0x7f8c8d;
                if (item.textura === 'madera') colorBase = 0x8b5a2b;
                if (item.textura === 'ladrillo') colorBase = 0xb22222;

                const mat = new THREE.MeshLambertMaterial({ color: colorBase });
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
    
    if (typeof window.calcularYMostrarPerimetro === 'function') {
        window.calcularYMostrarPerimetro();
    }
}

// --- 4. HELPERS Y CERRADO DE MODAL ---
function obtenerCookieCSRF(name) { // Extrae el valor de una cookie (usado para obtener csrftoken exigido por Django en POST)
    let cookieValue = null; // Valor por defecto si no se encuentra la cookie
    if (document.cookie && document.cookie !== '') { // Verifica que existan cookies en el navegador
        const cookies = document.cookie.split(';'); // Separa todas las cookies en un arreglo
        for (let i = 0; i < cookies.length; i++) { // Recorre cada cookie
            const cookie = cookies[i].trim(); // Elimina espacios en blanco alrededor
            if (cookie.substring(0, name.length + 1) === (name + '=')) { // Comprueba si coincide con el nombre buscado
                cookieValue = decodeURIComponent(cookie.substring(name.length + 1)); // Decodifica y guarda el valor
                break; // Detiene la búsqueda
            }
        }
    }
    return cookieValue; // Retorna el token encontrado o null
}

document.addEventListener("click", (e) => { // Delegación global de clics para cerrar el modal de "Mis Diseños"
    const modal = document.getElementById('modal-mis-disenos'); // Busca el modal en el DOM
    if (!modal) return; // Sale si el modal no existe en la página actual

    if ( // Comprueba si se hizo clic en algún botón o símbolo de cierre
        e.target.id === 'btn-cerrar-modal' || 
        e.target.classList.contains('close') || 
        e.target.innerText.trim() === '×' || 
        e.target.innerText.trim() === 'x' ||
        e.target.innerText.trim() === 'X'
    ) {
        modal.style.display = "none"; // Oculta el modal
    }

    if (e.target === modal) { // También cierra el modal si se hace clic fuera del contenido (sobre el fondo)
        modal.style.display = "none";
    }
});

async function cargarCatalogoPrefabricadas(scene, objetos, camera, controles, callbackActualizarUI) { // Carga y muestra el catálogo público de casas prefabricadas dentro del mismo modal de galería
    try {
        const response = await fetch('/api/obtener-casas-prefabricadas/'); // Consulta el catálogo público al backend
        const data = await response.json(); // Convierte la respuesta a JSON

        if (!response.ok || !data.disenos || data.disenos.length === 0) { // Valida que existan casas publicadas
            await DialogoUI.alert("Actualmente no hay casas prefabricadas en el catálogo público."); // Avisa si el catálogo está vacío
            return;
        }

        const modal = document.getElementById('modal-mis-disenos'); // Reutiliza el modal de galería
        const grid = document.getElementById('grid-disenos'); // Reutiliza la cuadrícula de tarjetas
        
        // Cambiamos el título temporalmente para que quede claro que es el catálogo
        const headerTitulo = modal.querySelector('.modal-header h2'); // Busca el encabezado del modal
        if (headerTitulo) headerTitulo.textContent = 'Catálogo de Casas Prefabricadas'; // Actualiza el título a catálogo público
        
        grid.innerHTML = ''; // Limpia contenido anterior
        modal.style.display = 'block'; // Muestra el modal
        modal.style.position = 'fixed'; // Fija su posición
        modal.style.zIndex = '999999'; // Lo mantiene sobre toda la interfaz
        modal.style.pointerEvents = 'auto'; // Habilita interacción

        data.disenos.forEach(proyecto => { // Dibuja una tarjeta por cada casa prefabricada
            const card = document.createElement('div'); // Crea elemento tarjeta
            card.className = 'tarjeta-diseno'; // Aplica estilo de tarjeta
            card.style.cursor = 'pointer'; // Cursor clicable
            card.style.position = 'relative'; // Posicionamiento relativo

            const imgUrl = proyecto.imagen_url 
                ? proyecto.imagen_url
                : 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='; // Usa imagen de captura o respaldo transparente
           const costoSeguro = Number(proyecto.costo_total) || 0; // Asegura un valor numérico válido para el costo
            
            // Las tarjetas del catálogo público no tienen botón de eliminar (solo el admin podría hacerlo desde Django Admin)
            card.innerHTML = `
                <img src="${imgUrl}" alt="Modelo: ${proyecto.nombre}">
                <div class="tarjeta-info">
                    <h3>${proyecto.nombre}</h3>
                    <p>📐 ${proyecto.area_cuadrada} m²</p>
                    <p class="precio-tarjeta">💰 $${costoSeguro} CLP</p>
                </div>
            `; // Inserta imagen, nombre, metraje y costo de la casa prefabricada

            // Al hacer clic, se carga el diseño público en la escena
            card.onclick = (e) => { // Carga la casa prefabricada como base editable
                e.stopPropagation(); // Evita propagación del clic
                modal.style.display = 'none'; // Cierra el modal
                
                // Restablecemos el título del modal a su original
                if (headerTitulo) headerTitulo.textContent = 'Mis Diseños Guardados'; // Restaura el título original para usos futuros

                // Llamamos a la misma función de reconstrucción (reutilizamos la lógica)
                // Se envía "null" en el ID para que, si el usuario decide guardar una modificación, se guarde como su PROYECTO PERSONAL nuevo y no intente sobrescribir el público.
                const proyectoCopia = {...proyecto, id: null}; // Clona el objeto anulando su ID para proteger el modelo original
                ejecutarCargaEscena3D(proyectoCopia, scene, objetos, camera, controles, callbackActualizarUI); // Carga la escena en Three.js
            };

            grid.appendChild(card); // Agrega la tarjeta a la cuadrícula
        });

    } catch (err) { // Captura fallos de red al obtener prefabricadas
        console.error("Error al cargar el catálogo de casas prefabricadas:", err); // Registra el error en consola
    }
}

function togglePanelDerecho() { // Alterna entre desplegar y contraer el panel lateral derecho de dimensiones y materiales
    const panel = document.querySelector('.panel-superior-derecho'); // Obtiene el panel derecho
    const btn = document.getElementById('btn-toggle-panel-der'); // Obtiene el botón de alternancia
    
    panel.classList.toggle('colapsado'); // Agrega o quita la clase CSS que retrae el panel
    
    if (panel.classList.contains('colapsado')) { // Actualiza el texto del botón según el estado actual
        btn.innerHTML = '▼ Mostrar Detalles'; // Texto cuando está cerrado
    } else {
        btn.innerHTML = '▲ Ocultar Detalles'; // Texto cuando está desplegado
    }
}

document.addEventListener('DOMContentLoaded', () => { // Inicializa el panel derecho en estado colapsado al cargar la página
    const panel = document.querySelector('.panel-superior-derecho'); // Busca el panel derecho
    const btn = document.getElementById('btn-toggle-panel-der'); // Busca su botón de control
    
    if (panel && btn) { // Si ambos elementos existen en esta vista
        panel.classList.add('colapsado'); // Lo deja contraído para dar mayor visibilidad al lienzo 3D
        btn.innerHTML = '▼ Mostrar Detalles'; // Sincroniza la etiqueta inicial del botón
    }
});