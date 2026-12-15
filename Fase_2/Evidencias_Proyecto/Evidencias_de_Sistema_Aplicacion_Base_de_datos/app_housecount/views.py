import json # Manejo de serialización y deserialización de datos JSON
import requests # Peticiones HTTP hacia APIs externas (mercado de casas)
import base64 # Decodificación de imágenes enviadas en formato Base64
import time # Generación de marcas de tiempo para nombres únicos de archivos
import re # Expresiones regulares para sanitizar textos de entrada
import urllib.request # Peticiones HTTP nativas para sincronización externa
import urllib.error # Captura de errores de red y timeout en urllib
import random # Generación de códigos numéricos aleatorios de recuperación
import os # Verificación y unión de rutas de archivos del sistema
from decimal import Decimal, InvalidOperation # Validación y conversión segura de valores numéricos de coste
from urllib.request import urlopen # Importación directa para abrir URLs
from email.mime.image import MIMEImage # Empaquetado de imágenes embebidas (CID) en correos

from django.core.files.base import ContentFile # Convierte bytes en archivos guardables en modelos Django
from django.shortcuts import render, redirect # Renderizado de plantillas HTML y redirecciones HTTP
from django.contrib.auth.forms import UserCreationForm, AuthenticationForm # Formularios nativos de registro e inicio de sesión
from django.contrib.auth import login, logout, authenticate # Gestión de sesiones y validación de credenciales
from django.contrib.auth.decorators import login_required, user_passes_test # Decoradores de control de acceso por sesión y rol
from django.contrib import messages # Sistema de mensajes flash hacia las plantillas
from django.http import JsonResponse # Respuestas HTTP en formato JSON para endpoints API
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie # Control de validación y emisión de cookies CSRF
from django.utils import timezone # Manejo de fecha/hora con zona horaria configurada
from django.utils.html import strip_tags # Eliminación de etiquetas HTML para prevenir XSS
from django.core.mail import send_mail, EmailMultiAlternatives, EmailMessage # Clases para envío de correos simples, HTML y con adjuntos
from django.conf import settings # Acceso a la configuración global del proyecto Django
from django.contrib.auth.models import User # Modelo nativo de usuarios de Django
from django.contrib.admin.views.decorators import staff_member_required # Restringe vistas exclusivamente a personal staff
from django.contrib.staticfiles import finders # Localizador de archivos estáticos del proyecto

from .models import ModeloCasa, Material, Habitacion, Proyecto3D, CategoriaMaterial, Avatar, CodigoRecuperacion, CasaPrefabricada # Modelos locales de la base de datos


# --- Utilidades ---

def comprobacion_admin(user): # Verifica si el usuario tiene privilegios de administrador
    return user.is_staff or user.is_superuser # Retorna True si es staff o superusuario

def adjuntar_logo_correo(correo): # Adjunta el logo institucional de forma embebida (inline) al correo
    ruta_logo = finders.find('imagen-galeria/logo_pagina.png') # Busca el logo en las rutas de archivos estáticos
    if not ruta_logo and getattr(settings, 'STATIC_ROOT', None): # Si no lo encuentra en desarrollo, busca en STATIC_ROOT
        ruta_logo = os.path.join(settings.STATIC_ROOT, 'imagen-galeria/logo_pagina.png') # Construye la ruta absoluta en producción

    if ruta_logo and os.path.exists(ruta_logo): # Verifica que el archivo exista en disco
        with open(ruta_logo, 'rb') as f: # Abre la imagen en modo lectura binaria
            logo = MIMEImage(f.read()) # Crea el objeto de imagen MIME
            logo.add_header('Content-ID', '<logo_housecount>') # Asigna el ID referenciado por src="cid:logo_housecount"
            logo.add_header('Content-Disposition', 'inline', filename='logo_pagina.png') # Configura la imagen como contenido incrustado
            correo.attach(logo) # Adjunta el logo al objeto correo


# --- Vistas de Navegación HTML ---

def inicio(request): # Vista principal (landing page)
    casas = CasaPrefabricada.objects.all().order_by('-fecha_creacion')[:6] # Obtiene las 6 casas prefabricadas más recientes
    return render(request, 'inicio.html', {'casas_prefabricadas': casas}) # Renderiza la página de inicio con el catálogo destacado

def contrucion(request): # Vista del simulador/constructor 3D
    return render(request, 'contrucion.html') # Renderiza la plantilla de construcción

def creacion_de_casas(request): # Vista para la sección de creación de casas
    return render(request, 'creacion_de_Casas.html') # Renderiza la plantilla correspondiente

def casas_modelo_1(request): # Vista de detalle de casa modelo 1
    return render(request, 'casas_modelo_1.html') # Renderiza la plantilla del modelo 1

def casas_rapidas(request): # Vista del catálogo de casas prefabricadas con filtros y comparativa de mercado
    # 1. Cargamos los diseños registrados por el admin
    modelos = CasaPrefabricada.objects.all() # Consulta todas las casas prefabricadas en la BD

    # 2. Capturamos solo los filtros que mantuvimos en el HTML
    precio_max = request.GET.get('precio_max') # Lee filtro opcional de precio máximo desde la URL
    m2_min = request.GET.get('m2_min') # Lee filtro opcional de metros cuadrados mínimos desde la URL
    
    # 3. Filtramos usando los nombres exactos de los campos de CasaPrefabricada
    if precio_max: # Si se indicó presupuesto máximo
        modelos = modelos.filter(costo_total__lte=precio_max) # Filtra modelos con costo menor o igual al límite
    if m2_min: # Si se indicó superficie mínima
        modelos = modelos.filter(area_cuadrada__gte=m2_min) # Filtra modelos con área mayor o igual al mínimo

    # 4. Lógica de la API del mercado
    casas_mercado = [] # Inicializa lista vacía de respaldo por si falla la API externa
    try: # Intenta consumir el JSON externo de precios de mercado
        url_api = "https://gist.githubusercontent.com/Benjaminunez/b367b26daa23044dd9ee7ee14ad3a8e0/raw/casas_api.json" # Endpoint del Gist con casas de referencia
        respuesta = requests.get(url_api, timeout=5) # Realiza petición GET con espera máxima de 5 segundos
        if respuesta.status_code == 200: # Verifica respuesta exitosa
            casas_mercado = respuesta.json() # Convierte la respuesta a lista/diccionario Python
    except Exception as e: # Captura errores de conexión o formato
        print(f"Error al conectar con la API: {e}") # Registra el error en consola sin tumbar la vista
    
    # 5. Pasamos todo al contexto
    context = { # Empaqueta datos para la plantilla HTML
        'modelos': modelos, # Modelos propios filtrados
        'filtros': { # Mantiene los valores de búsqueda escritos en el formulario
            'precio_max': precio_max or '',
            'm2_min': m2_min or '',
        },
        'casas_mercado': casas_mercado, # Datos de referencia externa
    }
        
    return render(request, 'casas_rapidas.html', context) # Renderiza el catálogo con los resultados


# --- API para Propiedades (Postman / Integraciones) ---

def casa_a_dict(casa): # Serializa una instancia de ModeloCasa a diccionario JSON
    return {
        'id': casa.id, # Identificador único
        'nombre': casa.nombre, # Nombre de la propiedad
        'metros_cuadrados': casa.metros_cuadrados, # Superficie en m²
        'habitaciones': casa.habitaciones, # Cantidad de habitaciones
        'banos': casa.banos, # Cantidad de baños
        'descripcion': casa.descripcion, # Descripción textual
        'precio': casa.precio, # Precio de la propiedad
        'imagen': casa.imagen.url if casa.imagen else None # URL de la imagen si existe
    }

@csrf_exempt # Desactiva verificación CSRF para permitir pruebas externas (ej. Postman)
def api_propiedades_unica(request): # Endpoint CRUD unificado (GET, POST, PUT/PATCH, DELETE) para ModeloCasa
    if request.method == 'GET': # Consulta individual o listado completo
        casa_id = request.GET.get('id') # Revisa si se envió parámetro ?id=
        if casa_id: # Si se pide una propiedad específica
            try:
                casa = ModeloCasa.objects.get(id=casa_id) # Busca el registro por ID
                return JsonResponse(casa_a_dict(casa), status=200) # Retorna la propiedad serializada
            except ModeloCasa.DoesNotExist: # Si no existe el ID
                return JsonResponse({'error': f'Propiedad con ID {casa_id} no encontrada'}, status=404) # Responde error 404
        else: # Si no se especifica ID
            casas = ModeloCasa.objects.all() # Obtiene todas las propiedades
            return JsonResponse({'propiedades': [casa_a_dict(c) for c in casas]}, status=200) # Retorna listado completo

    elif request.method == 'POST': # Creación de una o varias propiedades
        try:
            data = json.loads(request.body) # Parsea el cuerpo JSON recibido
            if isinstance(data, list): # Permite carga masiva si el JSON es una lista
                casas_creadas = [] # Acumula los IDs creados
                for item in data: # Recorre cada objeto de la lista
                    casa = ModeloCasa.objects.create( # Crea cada registro en la BD
                        nombre=item.get('nombre'),
                        metros_cuadrados=item.get('metros_cuadrados'),
                        habitaciones=item.get('habitaciones'),
                        banos=item.get('banos'),
                        descripcion=item.get('descripcion'),
                        precio=item.get('precio')
                    )
                    casas_creadas.append(casa.id) # Guarda el ID generado
                return JsonResponse({'mensaje': f'Se crearon {len(casas_creadas)} propiedades.', 'ids': casas_creadas}, status=201) # Confirma creación múltiple
            else: # Creación de un único registro
                casa = ModeloCasa.objects.create( # Inserta el registro en BD
                    nombre=data.get('nombre'),
                    metros_cuadrados=data.get('metros_cuadrados'),
                    habitaciones=data.get('habitaciones'),
                    banos=data.get('banos'),
                    descripcion=data.get('descripcion'),
                    precio=data.get('precio')
                )
                return JsonResponse({'mensaje': 'Propiedad creada exitosamente', 'id': casa.id}, status=201) # Confirma creación individual
        except Exception as e: # Captura errores de JSON inválido o campos erróneos
            return JsonResponse({'error': str(e)}, status=400) # Retorna error 400

    elif request.method in ['PUT', 'PATCH']: # Actualización total o parcial de una propiedad
        try:
            data = json.loads(request.body) # Lee el JSON de actualización
            casa_id = data.get('id') # Obtiene el ID a modificar
            if not casa_id: # Valida que el ID esté presente
                return JsonResponse({'error': 'Debes incluir el "id" en el JSON para actualizar'}, status=400)
                
            casa = ModeloCasa.objects.get(id=casa_id) # Recupera el registro existente
            casa.nombre = data.get('nombre', casa.nombre) # Actualiza nombre si viene en el JSON
            casa.metros_cuadrados = data.get('metros_cuadrados', casa.metros_cuadrados) # Actualiza m² si viene
            casa.habitaciones = data.get('habitaciones', casa.habitaciones) # Actualiza habitaciones si viene
            casa.banos = data.get('banos', casa.banos) # Actualiza baños si viene
            casa.descripcion = data.get('descripcion', casa.descripcion) # Actualiza descripción si viene
            casa.precio = data.get('precio', casa.precio) # Actualiza precio si viene
            casa.save() # Persiste los cambios en BD
            return JsonResponse({'mensaje': 'Propiedad actualizada exitosamente', 'propiedad': casa_a_dict(casa)}, status=200) # Retorna estado actualizado
            
        except ModeloCasa.DoesNotExist: # Si el ID no existe
            return JsonResponse({'error': 'Propiedad no encontrada'}, status=404)
        except Exception as e: # Otros errores de validación o formato
            return JsonResponse({'error': str(e)}, status=400)

    elif request.method == 'DELETE': # Eliminación de una propiedad
        try:
            casa_id = request.GET.get('id') # Intenta leer ID desde query string
            if not casa_id: # Si no vino en la URL, lo busca en el cuerpo JSON
                data = json.loads(request.body)
                casa_id = data.get('id')
                
            if not casa_id: # Valida presencia del ID
                return JsonResponse({'error': 'Debes enviar el id para eliminar'}, status=400)
                
            casa = ModeloCasa.objects.get(id=casa_id) # Busca el registro
            casa.delete() # Elimina la propiedad de la BD
            return JsonResponse({'mensaje': f'Propiedad con ID {casa_id} eliminada exitosamente'}, status=200) # Confirma eliminación
            
        except ModeloCasa.DoesNotExist: # Si el ID no existe
            return JsonResponse({'error': 'Propiedad no encontrada'}, status=404)
        except Exception as e: # Errores de lectura o formato
            return JsonResponse({'error': str(e)}, status=400)

    return JsonResponse({'error': 'Método no permitido'}, status=405) # Rechaza verbos HTTP no soportados


# --- API para Materiales y Módulos 3D ---

@csrf_exempt # Permite consumo directo desde cliente/Postman sin token CSRF
def api_materiales_3d(request): # Entrega el catálogo 3D (GET) o registra materiales (POST)
    if request.method == 'GET': # Consulta utilizada por script_casas1.js al cargar el simulador
        materiales = Material.objects.all() # Obtiene todos los materiales disponibles
        casas_db = CasaPrefabricada.objects.all() # Obtiene todas las casas prefabricadas
        
        lista_materiales = [ # Serializa cada material con sus recursos 3D e imagen
            {
                "id": mat.id, # ID del material
                "nombre": mat.nombre, # Nombre visible
                "coste": mat.coste, # Precio unitario
                "textura_key": mat.nombre.split()[0].lower() if mat.nombre else "default", # Clave de textura de respaldo a partir de la primera palabra
                "archivo_3d": mat.archivo_3d.url if mat.archivo_3d and mat.archivo_3d.name else None, # URL del modelo GLB/GLTF si existe
                "imagen": mat.imagen.url if mat.imagen and mat.imagen.name else None, # URL de miniatura del catálogo
                "categoria": mat.categoria.nombre if mat.categoria else "Sin Categoría" # Nombre de la categoría asignada
            }
            for mat in materiales
        ]
            
        lista_casas = [ # Serializa cada casa prefabricada con su escena 3D y cámara
            {
                "id": casa.id, # ID de la casa prefabricada
                "nombre": casa.nombre, # Nombre del modelo
                "descripcion": casa.descripcion, # Descripción del modelo
                "area_cuadrada": casa.area_cuadrada, # Área construida en m²
                "costo_total": casa.costo_total, # Presupuesto total
                "datos_escena": casa.datos_escena, # JSON con los bloques/modelos 3D
                "datos_camara": casa.datos_camara, # JSON con posición y target de cámara
                "imagen_captura": casa.imagen_captura.url if casa.imagen_captura and casa.imagen_captura.name else None # Miniatura capturada del canvas
            }
            for casa in casas_db
        ]
            
        return JsonResponse({ # Retorna ambos catálogos en un solo JSON
            "materiales": lista_materiales,
            "casas": lista_casas 
        }, safe=False)
        
    elif request.method == 'POST': # Inserta uno o varios materiales vía JSON
        try:
            body = json.loads(request.body) # Decodifica el cuerpo JSON
            
            def crear_material(item): # Función auxiliar para crear un material y su categoría si no existe
                nombre_cat = item.get('categoria') # Obtiene nombre de categoría
                cat_obj = None # Valor por defecto si no trae categoría
                if nombre_cat: # Busca o crea la categoría automáticamente
                    cat_obj, _ = CategoriaMaterial.objects.get_or_create(nombre=nombre_cat)
                return Material.objects.create( # Crea y retorna el material
                    nombre=item.get('nombre'),
                    coste=item.get('coste', 0),
                    dimensiones=item.get('dimensiones', ''),
                    unidad_medida=item.get('unidad_medida', 'Unidad'),
                    categoria=cat_obj
                )

            if isinstance(body, list): # Si envían una lista, realiza inserción masiva
                creados = [crear_material(item).id for item in body]
                return JsonResponse({"mensaje": f"Se crearon {len(creados)} materiales exitosamente.", "ids": creados}, status=201)
            else: # Si envían un objeto único, crea solo uno
                mat = crear_material(body)
                return JsonResponse({"mensaje": "Material creado exitosamente", "id": mat.id}, status=201)
                
        except Exception as e: # Retorna error ante JSON o datos inválidos
            return JsonResponse({"error": str(e)}, status=400)


# --- Autenticación de Usuarios ---

def registro(request): # Vista de registro de nuevos usuarios con soporte para avatar en archivo o Base64
    if request.method == 'POST': # Procesa el envío del formulario de registro
        datos_post = request.POST.copy() # Crea copia mutable de los datos POST
        
        if 'username' in datos_post: # Reemplaza espacios en el nombre de usuario por guiones bajos para cumplir reglas de Django
            datos_post['username'] = datos_post['username'].replace(' ', '_')
            
        form = UserCreationForm(datos_post) # Valida usuario y contraseñas con el formulario estándar de Django
        correo = request.POST.get('email', '') # Captura el correo electrónico ingresado
        avatar_base64 = request.POST.get('avatar_base64', '') # Captura imagen codificada en Base64 (persistencia si el form falla)
        
        if form.is_valid(): # Si los datos del usuario son válidos
            user = form.save(commit=False) # Crea instancia sin guardar todavía en BD
            if correo: # Asigna el email al usuario
                user.email = correo
            user.save() # Guarda el usuario en la base de datos
            
            avatar_file = request.FILES.get('avatar_file') # Revisa si se subió archivo de imagen directamente
            
            if avatar_file: # Si hay archivo subido
                if avatar_file.name.lower().endswith(('.png', '.jpg', '.jpeg')): # Valida extensión de imagen permitida
                    Avatar.objects.create(usuario=user, imagen=avatar_file) # Crea el registro de avatar asociado
            
            elif avatar_base64 and ';base64,' in avatar_base64: # Si vino como cadena Base64 desde el frontend
                try:
                    formato, imgstr = avatar_base64.split(';base64,') # Separa cabecera MIME del contenido codificado
                    ext = formato.split('/')[-1] # Extrae la extensión (png, jpeg, etc.)
                    nombre_archivo = f"avatar_{user.username}.{ext}" # Construye nombre del archivo
                    archivo_recuperado = ContentFile(base64.b64decode(imgstr), name=nombre_archivo) # Decodifica a archivo Django
                    Avatar.objects.create(usuario=user, imagen=archivo_recuperado) # Guarda el avatar en BD
                except Exception: # Ignora silenciosamente errores de decodificación para no impedir el registro
                    pass 
            
            login(request, user) # Inicia sesión automáticamente tras registrarse
            messages.success(request, f"¡Bienvenido {user.username}! Tu cuenta ha sido creada.") # Mensaje de bienvenida
            return redirect('inicio') # Redirige a la página principal
        else: # Si hubo errores de validación, recarga la vista conservando email y avatar temporal
            return render(request, 'inicioSesion/registroUser.html', {
                'form': form,
                'email_ingresado': correo,
                'avatar_base64': avatar_base64
            })
    else: # Si es GET, muestra el formulario vacío
        form = UserCreationForm()
        
    return render(request, 'inicioSesion/registroUser.html', {'form': form}) # Renderiza la página de registro

def iniciar_sesion(request): # Vista de inicio de sesión de usuarios
    if request.method == 'POST': # Procesa credenciales enviadas
        datos_post = request.POST.copy() # Copia mutable del POST
        
        if 'username' in datos_post: # Normaliza espacios a guiones bajos igual que en el registro
            datos_post['username'] = datos_post['username'].replace(' ', '_')
            
        form = AuthenticationForm(request, data=datos_post) # Valida formato de credenciales
        
        if form.is_valid(): # Si la validación del formulario es correcta
            username = form.cleaned_data.get('username') # Obtiene usuario limpio
            password = form.cleaned_data.get('password') # Obtiene contraseña limpia
            user = authenticate(username=username, password=password) # Verifica usuario y contraseña contra BD
            if user is not None: # Si las credenciales son válidas
                login(request, user) # Crea la sesión del usuario
                nombre_limpio = username.replace('_', ' ') # Restaura espacios para mostrar el nombre amigable
                messages.success(request, f"Has iniciado sesión como {nombre_limpio}.") # Notifica ingreso exitoso
                return redirect('inicio') # Redirige al inicio
        else: # Si las credenciales fallan
            messages.error(request, "Usuario o contraseña incorrectos.") # Muestra mensaje de error
    else: # Si es GET, inicializa formulario vacío
        form = AuthenticationForm()
        
    return render(request, 'inicioSesion/loginUser.html', {'form': form}) # Renderiza la vista de login

def cerrar_sesion(request): # Vista para cerrar la sesión activa
    logout(request) # Elimina la sesión del usuario en Django
    messages.info(request, "Has cerrado sesión exitosamente.") # Muestra aviso informativo
    return redirect('inicio') # Redirige a la página principal


# --- Guardar / Cargar Escenas 3D ---

@csrf_exempt # Permite guardado mediante fetch desde el simulador 3D
def guardar_diseno(request): # Guarda o actualiza un proyecto 3D (catálogo prefabricado, usuario registrado o invitado)
    if request.method == 'POST': # Solo procesa peticiones POST
        data = json.loads(request.body) # Parsea el payload enviado por el frontend
        
        proyecto_id = data.get('proyecto_id') # ID existente si es actualización, o None si es proyecto nuevo
        
        # --- INICIO DE SANITIZACIÓN BACKEND ---
        nombre_crudo = data.get('nombre_proyecto', 'Sin Nombre') # Obtiene el nombre enviado
        
        # 1. Quitar cualquier etiqueta HTML oculta (previene inyección de scripts)
        nombre_limpio = strip_tags(nombre_crudo) # Remueve etiquetas HTML/JS
        
        # 2. Refuerzo: eliminar caracteres que suelen usarse en inyecciones
        nombre_limpio = re.sub(r'[<>"\';=]', '', nombre_limpio) # Elimina símbolos peligrosos
        
        # 3. Limitar a 50 caracteres máximos y quitar espacios en los bordes
        nombre = nombre_limpio[:50].strip() # Recorta longitud máxima y limpia bordes
        
        # 4. Si después de limpiar quedó vacío, asignamos un valor por defecto
        if not nombre: # Asegura que nunca se guarde un título vacío
            nombre = 'Diseño sin nombre'
        # --- FIN DE SANITIZACIÓN BACKEND ---

        es_prefabricada = data.get('es_prefabricada', False) # Indica si el admin guarda en catálogo público
        descripcion = data.get('descripcion', '') # Descripción del proyecto (usada en prefabricadas)
        
        parametros_guardado = { # Diccionario común con los campos de la escena 3D
            'nombre': nombre, # Nombre sanitizado
            'costo_total': data.get('costo_total', 0), # Presupuesto total calculado
            'datos_escena': data.get('datos_escena'), # Lista JSON de objetos en la escena
            'datos_camara': data.get('datos_camara'), # Coordenadas de posición y enfoque de cámara
        }

        captura_b64 = data.get('captura_base64') # Miniatura del canvas 3D en Base64
        archivo_imagen = None # Archivo binario decodificado (si aplica)
        nombre_archivo = None # Nombre del archivo de captura
        if captura_b64 and ';base64,' in captura_b64: # Decodifica la captura si fue enviada
            format_str, imgstr = captura_b64.split(';base64,') # Separa cabecera MIME y datos Base64
            ext = format_str.split('/')[-1] # Obtiene extensión de la imagen
            nombre_archivo = f"diseno_{nombre.replace(' ', '_')}_{int(time.time())}.{ext}" # Genera nombre único con timestamp
            archivo_imagen = ContentFile(base64.b64decode(imgstr)) # Crea archivo en memoria listo para ImageField
        
        if es_prefabricada and request.user.is_superuser: # Caso 1: Superusuario guardando una CasaPrefabricada pública
            parametros_prefabricada = parametros_guardado.copy() # Copia parámetros base
            parametros_prefabricada['descripcion'] = descripcion # Agrega descripción de catálogo
            
            if proyecto_id: # Actualiza una casa prefabricada existente
                CasaPrefabricada.objects.filter(id=proyecto_id).update(**parametros_prefabricada)
                if archivo_imagen: # Actualiza captura si se envió nueva imagen
                    obj = CasaPrefabricada.objects.get(id=proyecto_id)
                    obj.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(proyecto_id) # Conserva ID como texto
            else: # Crea una nueva casa prefabricada
                nueva_casa = CasaPrefabricada.objects.create(**parametros_prefabricada)
                if archivo_imagen: # Adjunta la miniatura generada
                    nueva_casa.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(nueva_casa.id) # Obtiene nuevo ID
            return JsonResponse({'estado': 'exito', 'id': obj_id}) # Responde con éxito e ID
            
        elif request.user.is_authenticated: # Caso 2: Usuario autenticado guardando su Proyecto3D personal
            parametros_guardado['usuario'] = request.user # Asocia el diseño al usuario en sesión
            if proyecto_id: # Actualiza solo si el proyecto pertenece a ese usuario
                Proyecto3D.objects.filter(id=proyecto_id, usuario=request.user).update(**parametros_guardado)
                if archivo_imagen: # Guarda la captura actualizada
                    obj = Proyecto3D.objects.get(id=proyecto_id, usuario=request.user)
                    obj.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(proyecto_id)
            else: # Crea un nuevo Proyecto3D para el usuario
                nuevo_proyecto = Proyecto3D.objects.create(**parametros_guardado)
                if archivo_imagen: # Guarda la captura inicial
                    nuevo_proyecto.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(nuevo_proyecto.id)
            return JsonResponse({'estado': 'exito', 'id': obj_id}) # Retorna confirmación e ID
            
        else: # Caso 3: Usuario invitado identificado por session_id
            session_id = data.get('session_id') # Lee identificador de sesión temporal
            if not session_id: # Rechaza si no viene session_id
                return JsonResponse({'estado': 'error', 'mensaje': 'Falta identificador de sesión para invitado'}, status=400)
                
            parametros_guardado['session_id'] = session_id # Vincula el proyecto al session_id
            if proyecto_id: # Actualiza proyecto temporal existente
                Proyecto3D.objects.filter(id=proyecto_id, session_id=session_id).update(**parametros_guardado)
                if archivo_imagen: # Actualiza miniatura
                    obj = Proyecto3D.objects.get(id=proyecto_id, session_id=session_id)
                    obj.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(proyecto_id)
            else: # Crea nuevo proyecto temporal
                nuevo_proyecto = Proyecto3D.objects.create(**parametros_guardado)
                if archivo_imagen: # Guarda miniatura
                    nuevo_proyecto.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(nuevo_proyecto.id)
            return JsonResponse({'estado': 'exito', 'id': obj_id}) # Retorna confirmación e ID

    return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido'}, status=405) # Solo acepta POST

@ensure_csrf_cookie # Garantiza que el navegador reciba la cookie CSRF para futuras peticiones POST
def obtener_disenos(request): # Devuelve los proyectos 3D guardados del usuario autenticado
    if not request.user.is_authenticated: # Bloquea acceso a usuarios no logueados
        return JsonResponse({'estado': 'error', 'mensaje': 'Debes iniciar sesión.'}, status=403)
    
    proyectos = Proyecto3D.objects.filter(usuario=request.user).order_by('-fecha_modificacion') # Obtiene proyectos del usuario ordenados del más reciente al más antiguo
    
    lista = [ # Serializa cada proyecto para la galería "Mis Modelos" y carga automática
        {
            'id': p.id, # ID del proyecto
            'nombre': p.nombre, # Nombre del diseño
            'costo_total': float(p.costo_total), # Costo convertido a flotante JSON
            'fecha': p.fecha_modificacion.strftime('%d/%m/%Y %H:%M'), # Fecha formateada legible
            'datos_escena': p.datos_escena, # Geometrías y posiciones 3D
            'datos_camara': p.datos_camara, # Estado de cámara guardado
            'imagen_url': p.imagen_captura.url if p.imagen_captura else None, # URL de la miniatura
            'area_cuadrada': float(p.area_cuadrada) if p.area_cuadrada else 0.0 # Área construida
        }
        for p in proyectos
    ]
        
    return JsonResponse({'estado': 'exito', 'disenos': lista}) # Retorna el listado al frontend

@login_required # Requiere sesión activa para eliminar proyectos
def eliminar_diseno(request): # Elimina un proyecto 3D propio y su imagen asociada
    if request.method == 'POST': # Solo permite eliminación mediante POST
        try:
            data = json.loads(request.body) # Lee el JSON con el ID
            proyecto_id = data.get('proyecto_id') # Extrae el ID del proyecto
            
            if proyecto_id: # Si se recibió un ID válido
                proyecto = Proyecto3D.objects.get(id=proyecto_id, usuario=request.user) # Valida que el proyecto exista y pertenezca al usuario
                if proyecto.imagen_captura: # Si tiene archivo de miniatura en disco
                    proyecto.imagen_captura.delete(save=False) # Borra el archivo físico para no dejar basura
                proyecto.delete() # Elimina el registro de la base de datos
                
                return JsonResponse({'estado': 'exito', 'mensaje': 'Proyecto eliminado correctamente'}) # Confirma borrado
                
        except Proyecto3D.DoesNotExist: # Si no existe o pertenece a otro usuario
            return JsonResponse({'estado': 'error', 'mensaje': 'El proyecto no existe o no tienes permisos.'}, status=404)
        except Exception as e: # Cualquier otro error de formato o ejecución
            return JsonResponse({'estado': 'error', 'mensaje': str(e)}, status=400)
            
    return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido'}, status=405) # Rechaza métodos distintos a POST


# --- Recuperación de Contraseña ---

def recuperar_clave_correo(request): # Paso 1 de recuperación: valida el correo, genera código de 6 dígitos y lo envía por email
    if request.method == 'POST': # Al enviar el correo en el formulario
        email = request.POST.get('email', '').strip() # Obtiene y limpia espacios del correo

        if not email: # Valida que no esté vacío
            messages.error(request, "Por favor, ingresa un correo electrónico válido.")
            return render(request, 'recuperacion/solicitar_correo.html')

        user = User.objects.filter(email__iexact=email).first() # Busca usuario ignorando mayúsculas/minúsculas

        if not user: # Si no existe cuenta con ese correo
            messages.error(request, "No encontramos ninguna cuenta con ese correo electrónico.")
            return render(request, 'recuperacion/solicitar_correo.html')

        codigo = str(random.randint(100000, 999999)) # Genera un código numérico aleatorio de 6 dígitos

        CodigoRecuperacion.objects.filter(usuario=user).delete() # Invalida códigos anteriores del mismo usuario
        CodigoRecuperacion.objects.create(usuario=user, codigo=codigo) # Registra el nuevo código con marca de tiempo

        asunto = 'Código de Recuperación - HouseCount Simulator' # Asunto del correo electrónico
        cuerpo_texto = f'Hola {user.username},\n\nTu código de recuperación es: {codigo}\n\nEste código expirará en 15 minutos.' # Versión texto plano de respaldo

        cuerpo_html = f"""
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
            <div style="background-color: #f97316; padding: 20px; text-align: center; color: white;">
                <h2 style="margin: 0; font-size: 24px;">
                    <img src="cid:logo_housecount" alt="HouseCount Simulator" style="max-height: 60px; width: auto; display: inline-block; vertical-align: middle; background-color: #ffffff; padding: 6px 14px; border-radius: 8px;">
                </h2>
                <p style="margin: 10px 0 0 0; font-size: 14px; opacity: 0.95;">Recuperación de Contraseña</p>
            </div>
            <div style="padding: 30px; background-color: #ffffff; color: #333;">
                <p style="font-size: 16px; margin-top: 0;">Hola <strong>{user.username}</strong>,</p>
                <p style="font-size: 16px; line-height: 1.5;">Hemos recibido una solicitud para restablecer la contraseña de tu cuenta. Por favor, ingresa el siguiente código en el simulador para continuar:</p>
                <div style="text-align: center; margin: 35px 0;">
                    <span style="display: inline-block; background-color: #fff7ed; border: 2px dashed #f97316; color: #ea580c; font-size: 36px; font-weight: bold; letter-spacing: 8px; padding: 15px 30px; border-radius: 8px;">
                        {codigo}
                    </span>
                </div>
                <p style="text-align: center; font-size: 14px; color: #f97316; font-weight: bold; margin-bottom: 25px;">
                    ⏳ Este código expirará en 15 minutos.
                </p>
                <p style="font-size: 14px; color: #64748b; line-height: 1.5; margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 15px;">
                    ⚠️ Si no solicitaste cambiar tu contraseña, puedes ignorar este correo con tranquilidad. Tu cuenta sigue estando protegida.
                </p>
            </div>
            <div style="background-color: #1e293b; color: #94a3b8; text-align: center; padding: 15px; font-size: 12px;">
                © 2026 HouseCount Simulator.<br>
                Este es un mensaje de seguridad automático, por favor no respondas a este correo.
            </div>
        </div>
        """ # Plantilla HTML estilizada con el código destacado

        correo = EmailMultiAlternatives( # Construye el correo multiparte (texto + HTML)
            subject=asunto,
            body=cuerpo_texto,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[user.email],
        )
        correo.attach_alternative(cuerpo_html, "text/html") # Adjunta la versión HTML
        correo.mixed_subtype = 'related' # Permite renderizar imágenes inline por CID
        adjuntar_logo_correo(correo) # Incrusta el logo de HouseCount
        correo.send(fail_silently=False) # Envía el correo vía SMTP

        request.session['reset_email'] = user.email # Guarda el correo en sesión para el paso 2
        return redirect('recuperar_clave_codigo') # Redirige al formulario de ingreso de código

    return render(request, 'recuperacion/solicitar_correo.html') # Muestra el formulario de solicitud de correo

def recuperar_clave_codigo(request): # Paso 2 de recuperación: verifica el código y su vigencia de 15 minutos
    email = request.session.get('reset_email') # Recupera el correo almacenado en el paso 1
    if not email: # Si no pasó por el paso 1, redirige al inicio del flujo
        return redirect('recuperar_clave_correo')

    if request.method == 'POST': # Valida el código ingresado por el usuario
        codigo_ingresado = request.POST.get('codigo') # Obtiene el código del formulario
        try:
            user = User.objects.get(email=email) # Busca el usuario
            registro = CodigoRecuperacion.objects.get(usuario=user, codigo=codigo_ingresado) # Verifica coincidencia exacta del código
            
            tiempo_transcurrido = timezone.now() - registro.creado_en # Calcula antigüedad del código
            if tiempo_transcurrido.total_seconds() > 900: # Comprueba si superó los 15 minutos (900 segundos)
                messages.error(request, "El código ha expirado. Solicita uno nuevo.")
                return redirect('recuperar_clave_correo')
                
            request.session['codigo_valido'] = True # Autoriza en sesión el cambio de contraseña
            return redirect('recuperar_clave_nueva') # Pasa al paso 3
            
        except (User.DoesNotExist, CodigoRecuperacion.DoesNotExist): # Código incorrecto o usuario inexistente
            messages.error(request, "El código ingresado es incorrecto.")

    return render(request, 'recuperacion/ingresar_codigo.html', {'email': email}) # Muestra la vista para ingresar código

def recuperar_clave_nueva(request): # Paso 3 de recuperación: establece la nueva contraseña y limpia sesión/códigos
    email = request.session.get('reset_email') # Recupera email de sesión
    
    if not email or not request.session.get('codigo_valido'): # Bloquea acceso directo si no validó el código antes
        return redirect('recuperar_clave_correo')

    if request.method == 'POST': # Procesa la nueva contraseña
        pass1 = request.POST.get('pass1') # Primera entrada de contraseña
        pass2 = request.POST.get('pass2') # Confirmación de contraseña
        
        if pass1 == pass2 and len(pass1) >= 8: # Verifica coincidencia y longitud mínima de 8 caracteres
            user = User.objects.get(email=email) # Obtiene el usuario
            user.set_password(pass1) # Encripta (hashea) la nueva contraseña
            user.save() # Guarda el cambio en BD
            
            CodigoRecuperacion.objects.filter(usuario=user).delete() # Elimina el código usado para evitar reutilización
            del request.session['reset_email'] # Limpia el correo de la sesión
            del request.session['codigo_valido'] # Limpia la bandera de autorización
            
            messages.success(request, "¡Tu contraseña ha sido actualizada exitosamente! Ya puedes iniciar sesión.")
            return redirect('login') # Redirige al inicio de sesión
        else: # Error si no coinciden o es muy corta
            messages.error(request, "Las contraseñas no coinciden o tienen menos de 8 caracteres.")

    return render(request, 'recuperacion/nueva_clave.html') # Muestra el formulario de nueva contraseña


# --- Edición de Perfil ---

@login_required # Solo usuarios autenticados pueden editar su perfil
def editar_perfil(request): # Actualiza nombre de usuario, correo y avatar del usuario actual
    if request.method == 'POST': # Procesa el envío del modal de perfil
        nuevo_username = request.POST.get('username', '').replace(' ', '_') # Normaliza espacios del username
        nuevo_email = request.POST.get('email') # Obtiene el nuevo email
        nuevo_avatar = request.FILES.get('avatar') # Obtiene archivo de imagen si el usuario subió uno

        usuario = request.user # Referencia al usuario logueado
        usuario.username = nuevo_username # Asigna nuevo username
        usuario.email = nuevo_email # Asigna nuevo correo
        
        if nuevo_avatar: # Si se subió una nueva foto de perfil
            avatar_obj, created = Avatar.objects.get_or_create(usuario=usuario) # Obtiene o crea el registro Avatar del usuario
            avatar_obj.imagen = nuevo_avatar # Reemplaza la imagen
            avatar_obj.save() # Guarda el avatar en BD y almacenamiento
            
        usuario.save() # Guarda los cambios del usuario
        
        messages.success(request, '¡Tu perfil ha sido actualizado exitosamente!', extra_tags='success') # Notifica éxito
        
    ruta_anterior = request.META.get('HTTP_REFERER', 'inicio') # Obtiene la URL desde donde se llamó la edición
    return redirect(ruta_anterior) # Regresa al usuario a la misma página donde estaba


# --- Correos de Contacto e Informes ---

def enviar_contacto(request): # Procesa el formulario de contacto web y envía correo al equipo de HouseCount
    if request.method == 'POST': # Solo acepta envío POST
        nombre = request.POST.get('user_name') # Nombre del remitente
        correo_usuario = request.POST.get('user_email') # Correo del remitente
        mensaje = request.POST.get('message') # Cuerpo de la consulta

        asunto = f"Nuevo mensaje desde la Web de: {nombre}" # Asunto del mensaje
        cuerpo_texto = f"Mensaje de: {nombre}\nCorreo: {correo_usuario}\n\nMensaje:\n{mensaje}" # Versión texto plano

        cuerpo_html = f"""
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
            <div style="background-color: #f97316; padding: 20px; text-align: center; color: white;">
                <img src="cid:logo_housecount" alt="HouseCount Simulator" style="max-height: 60px; width: auto; display: inline-block; vertical-align: middle; background-color: #ffffff; padding: 6px 14px; border-radius: 8px;">
                <p style="margin: 5px 0 0 0; font-size: 14px; opacity: 0.9;">Nuevo mensaje de contacto</p>
            </div>
            <div style="padding: 25px; background-color: #ffffff; color: #333;">
                <p style="font-size: 16px; margin-top: 0;">Hola Equipo,</p>
                <p style="font-size: 16px;">Has recibido una nueva consulta a través del formulario de la web:</p>
                <div style="background-color: #f8fafc; padding: 15px; border-radius: 5px; margin: 20px 0; border: 1px solid #e2e8f0;">
                    <p style="margin: 0 0 10px 0; font-size: 15px;"><strong>👤 Nombre:</strong> {nombre}</p>
                    <p style="margin: 0; font-size: 15px;"><strong>✉️ Correo:</strong> <a href="mailto:{correo_usuario}" style="color: #f97316; text-decoration: none;">{correo_usuario}</a></p>
                </div>
                <h3 style="margin-bottom: 10px; color: #1e293b; border-bottom: 2px solid #f1f5f9; padding-bottom: 5px; font-size: 16px;">📝 Mensaje del cliente:</h3>
                <div style="background-color: #f8fafc; padding: 15px; border-left: 4px solid #f97316; border-radius: 0 4px 4px 0;">
                    <p style="margin: 0; font-size: 15px; line-height: 1.6; white-space: pre-wrap;">{mensaje}</p>
                </div>
            </div>
            <div style="background-color: #1e293b; color: #94a3b8; text-align: center; padding: 15px; font-size: 12px;">
                © 2026 HouseCount Simulator.<br>
                Este es un mensaje automático generado por el sistema.
            </div>
        </div>
        """ # Plantilla HTML con los datos del cliente y su mensaje

        try: # Intenta enviar el correo mediante SMTP
            correo = EmailMultiAlternatives( # Crea correo dirigido al buzón oficial con Reply-To al cliente
                subject=asunto,
                body=cuerpo_texto,
                from_email=settings.EMAIL_HOST_USER, 
                to=['housecountsimulator@gmail.com'], 
                reply_to=[correo_usuario] 
            )
            correo.attach_alternative(cuerpo_html, "text/html") # Agrega versión HTML
            correo.mixed_subtype = 'related' # Habilita imágenes embebidas
            adjuntar_logo_correo(correo) # Adjunta el logo
            correo.send(fail_silently=False) # Dispara el envío
            
            return JsonResponse({'status': 'success', 'mensaje': '¡Mensaje enviado con éxito! Te contactaremos pronto.'}) # Respuesta JSON de éxito
        except Exception as e: # Captura errores de servidor SMTP
            return JsonResponse({'status': 'error', 'mensaje': 'Hubo un error al enviar el mensaje. Intenta más tarde.'})
            
    return JsonResponse({'status': 'invalid', 'mensaje': 'Método no permitido.'}) # Rechaza métodos distintos a POST

@csrf_exempt # Permite lectura pública desde el simulador 3D sin requerir CSRF
def obtener_casas_prefabricadas(request): # Devuelve todas las casas prefabricadas ordenadas de más nueva a más antigua
    if request.method == 'GET': # Solo acepta peticiones GET
        casas = CasaPrefabricada.objects.all().order_by('-fecha_creacion') # Consulta todas las casas prefabricadas
        lista = [ # Serializa cada casa prefabricada con escena, cámara y metadatos
            {
                'id': str(c.id), # ID en texto
                'nombre': c.nombre, # Nombre del modelo
                'descripcion': c.descripcion, # Descripción del modelo
                'costo_total': float(c.costo_total), # Presupuesto total
                'datos_escena': c.datos_escena, # JSON de la escena 3D
                'datos_camara': c.datos_camara, # JSON de la cámara
                'imagen_url': c.imagen_captura.url if c.imagen_captura else None, # URL de miniatura
                'area_cuadrada': float(c.area_cuadrada) if c.area_cuadrada else 0.0 # Superficie en m²
            }
            for c in casas
        ]
        return JsonResponse({'estado': 'exito', 'disenos': lista}) # Retorna el listado en JSON
    return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido'}, status=405) # Rechaza verbos distintos a GET

@login_required # Solo usuarios con sesión activa pueden recibir su informe por correo
def enviar_informe_correo_view(request): # Recibe el PDF generado en el navegador y lo envía al correo del usuario
    if request.method == 'POST': # Procesa el FormData enviado por fetch
        if 'informe_pdf' in request.FILES: # Comprueba que se haya adjuntado el archivo PDF
            pdf_file = request.FILES['informe_pdf'] # Obtiene el archivo PDF en memoria
            usuario = request.user # Usuario autenticado
            correo_destino = usuario.email # Dirección de correo registrada del usuario
            
            asunto = f"Informe de Construcción - Proyecto de {usuario.username}" # Asunto personalizado
            
            cuerpo_texto = f"Hola {usuario.username},\n\nAdjuntamos el informe detallado de tu proyecto generado desde el plano 3D.\n\nSaludos,\nEquipo de HouseCountSimulator." # Texto plano de respaldo
            
            cuerpo_html = f"""
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                <div style="background-color: #f97316; padding: 20px; text-align: center; color: white;">
                    <img src="cid:logo_housecount" alt="HouseCount Simulator" style="max-height: 60px; width: auto; display: inline-block; vertical-align: middle; background-color: #ffffff; padding: 6px 14px; border-radius: 8px;">
                    <p style="margin: 5px 0 0 0; font-size: 14px; opacity: 0.9;">Tu Informe Técnico de Construcción</p>
                </div>
                <div style="padding: 30px; background-color: #ffffff; color: #333;">
                    <p style="font-size: 16px; margin-top: 0;">Hola <strong>{usuario.username}</strong>,</p>
                    <p style="font-size: 16px; line-height: 1.5;">Adjuntamos el informe detallado de tu proyecto generado desde el plano 3D interactivo.</p>
                    
                    <div style="background-color: #f8fafc; padding: 15px; border-left: 4px solid #f97316; border-radius: 0 4px 4px 0; margin: 20px 0; border-top: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0;">
                        <p style="margin: 0 0 10px 0; font-size: 15px; font-weight: bold; color: #1e293b;">En el PDF adjunto encontrarás:</p>
                        <ul style="margin: 0; padding-left: 20px; color: #475569; font-size: 14px; line-height: 1.6;">
                            <li>Cálculo exacto de perímetros y área construida.</li>
                            <li>Desglose de materiales, módulos y piezas.</li>
                            <li>Presupuesto total estimado del diseño.</li>
                        </ul>
                    </div>
                    
                    <p style="font-size: 14px; color: #64748b; margin-top: 25px;">
                        ¡Gracias por utilizar nuestra herramienta para planificar tus proyectos!
                    </p>
                </div>
                <div style="background-color: #1e293b; color: #94a3b8; text-align: center; padding: 15px; font-size: 12px;">
                    © 2026 HouseCount Simulator.<br>
                    Este es un correo generado automáticamente.
                </div>
            </div>
            """ # Plantilla HTML de presentación del informe adjunto
            
            try: # Arma y envía el correo con el PDF adjunto
                correo = EmailMultiAlternatives(
                    subject=asunto,
                    body=cuerpo_texto,
                    from_email=settings.EMAIL_HOST_USER,
                    to=[correo_destino]
                )
                correo.attach_alternative(cuerpo_html, "text/html") # Agrega cuerpo HTML
                adjuntar_logo_correo(correo) # Incrusta logo corporativo
                correo.attach(pdf_file.name, pdf_file.read(), 'application/pdf') # Adjunta el binario PDF
                correo.send(fail_silently=False) # Envía el correo
                
                return JsonResponse({'status': 'success'}) # Confirma envío al frontend
            except Exception as e: # Captura errores de envío SMTP
                return JsonResponse({'status': 'error', 'mensaje': 'Error al enviar el correo.'})
                
        return JsonResponse({'status': 'error', 'mensaje': 'No se recibió ningún archivo PDF adjunto.'}) # Error si faltó el archivo
        
    return JsonResponse({'status': 'invalid', 'mensaje': 'Método no permitido.'}) # Solo acepta POST


# --- API Administración de Materiales ---

@login_required # Requiere sesión activa
@user_passes_test(comprobacion_admin, login_url='/') # Restringe a administradores (staff o superuser)
def api_agregar_material(request): # Endpoint administrativo para crear un nuevo material en la BD
    if request.method == 'POST': # Solo acepta peticiones POST
        try:
            data = json.loads(request.body) # Lee los datos JSON del nuevo material
            
            nombre = data.get('nombre') # Nombre del material
            coste = data.get('coste', 0) # Precio unitario
            dimensiones = data.get('dimensiones', '') # Medidas descriptivas
            unidad_medida = data.get('unidad_medida', 'Unidad') # Unidad de cobro/medida
            categoria_nombre = data.get('categoria') # Nombre de la categoría a asignar

            if not nombre: # Valida campo obligatorio
                return JsonResponse({'estado': 'error', 'mensaje': 'El nombre del material es obligatorio.'}, status=400)

            # Buscamos la instancia de la categoría en la base de datos
            try:
                categoria_instancia = CategoriaMaterial.objects.get(nombre__iexact=categoria_nombre) # Busca la categoría ignorando mayúsculas
            except CategoriaMaterial.DoesNotExist: # Rechaza si la categoría no está registrada
                return JsonResponse({'estado': 'error', 'mensaje': f'La categoría "{categoria_nombre}" no existe en la base de datos.'}, status=400)

            # Crea el registro en la base de datos
            # Los campos imagen y archivo_3d quedarán vacíos hasta que se suban por el panel
            nuevo_material = Material.objects.create( # Inserta el registro en la tabla Material
                nombre=nombre,
                coste=coste,
                dimensiones=dimensiones,
                unidad_medida=unidad_medida,
                categoria=categoria_instancia
            )

            return JsonResponse({ # Confirma creación y retorna el ID generado
                'estado': 'exito',
                'mensaje': 'Material registrado en la base de datos correctamente.',
                'id': nuevo_material.id
            })

        except Exception as e: # Captura errores inesperados del servidor
            return JsonResponse({'estado': 'error', 'mensaje': f'Error del servidor: {str(e)}'}, status=500)
            
    return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido. Solo se acepta POST.'}, status=405) # Solo permite POST

@login_required # Requiere sesión activa
@user_passes_test(comprobacion_admin, login_url='/') # Restringe a administradores
def api_listar_materiales(request): # Endpoint administrativo para listar todos los materiales registrados
    if request.method == 'GET': # Solo responde a GET
        # Obtenemos todos los materiales y los pasamos a diccionario
        materiales = Material.objects.all().values( # Consulta ligera trayendo solo campos necesarios y nombre de categoría
            'id', 'nombre', 'coste', 'dimensiones', 'unidad_medida', 'categoria__nombre'
        ).order_by('-id') # Ordenados por el más nuevo primero
        
        return JsonResponse({ # Retorna total y arreglo de materiales
            'estado': 'exito', 
            'total': materiales.count(),
            'data': list(materiales)
        })


@login_required # Requiere sesión activa
@user_passes_test(comprobacion_admin, login_url='/') # Restringe a administradores
def api_modificar_material(request): # Endpoint administrativo para editar un material existente por su ID
    if request.method != 'POST': # Procesa la modificación únicamente mediante POST
        return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido. Solo POST.'}, status=405)

    try:
        data = json.loads(request.body) # Lee el JSON con campos a modificar
        material_id = data.get('id') # Obtiene el ID del material objetivo
        
        if not material_id: # Valida que se haya indicado un ID
            return JsonResponse({'estado': 'error', 'mensaje': 'Se requiere el ID del material a modificar.'}, status=400)
            
        # Buscamos el material en la base de datos
        material = Material.objects.get(id=material_id) # Recupera el material de la BD
        campos_modificados = [] # Registra qué columnas fueron realmente actualizadas
        
        # Actualizamos los campos aceptando claves en español e inglés
        nuevo_nombre = data.get('nombre', data.get('name'))
        if nuevo_nombre is not None:
            material.nombre = str(nuevo_nombre).strip()[:150]
            campos_modificados.append('nombre')

        nuevo_coste = data.get('coste', data.get('precio', data.get('price')))
        if nuevo_coste is not None and nuevo_coste != '':
            try:
                coste_decimal = Decimal(str(nuevo_coste).replace(',', '.'))
                if coste_decimal < 0:
                    return JsonResponse({'estado': 'error', 'mensaje': 'El coste no puede ser negativo.'}, status=400)
                material.coste = coste_decimal
                campos_modificados.append('coste')
            except InvalidOperation:
                return JsonResponse({'estado': 'error', 'mensaje': f'Valor de coste inválido: {nuevo_coste}'}, status=400)

        nuevas_dim = data.get('dimensiones', data.get('dimensions'))
        if nuevas_dim is not None:
            material.dimensiones = str(nuevas_dim).strip()[:100]
            campos_modificados.append('dimensiones')

        nueva_unidad = data.get('unidad_medida', data.get('unit'))
        if nueva_unidad is not None:
            material.unidad_medida = str(nueva_unidad).strip()[:50]
            campos_modificados.append('unidad_medida')

        nueva_categoria = data.get('categoria', data.get('category'))
        if nueva_categoria is not None: # Si se cambia la categoría, valida que exista
            try:
                categoria_instancia = CategoriaMaterial.objects.get(nombre__iexact=str(nueva_categoria).strip())
                material.categoria = categoria_instancia
                campos_modificados.append('categoria')
            except CategoriaMaterial.DoesNotExist: # Error si la categoría indicada no existe
                return JsonResponse({'estado': 'error', 'mensaje': f'La categoría "{nueva_categoria}" no existe.'}, status=400)

        if not campos_modificados: # Evita confirmar éxito si no llegó ningún campo válido
            return JsonResponse({
                'estado': 'error',
                'mensaje': f'No se recibieron campos válidos para actualizar. Claves recibidas: {list(data.keys())}'
            }, status=400)
                
        material.save(update_fields=campos_modificados) # Guarda únicamente los campos modificados en la BD
        return JsonResponse({
            'estado': 'exito',
            'mensaje': 'Material actualizado correctamente.',
            'campos_modificados': campos_modificados,
            'material': {
                'id': material.id,
                'nombre': material.nombre,
                'coste': float(material.coste),
                'dimensiones': material.dimensiones,
                'unidad_medida': material.unidad_medida,
                'categoria': material.categoria.nombre if material.categoria else None
            }
        })
        
    except Material.DoesNotExist: # Error 404 si el ID no existe
        return JsonResponse({'estado': 'error', 'mensaje': 'El material con ese ID no existe.'}, status=404)
    except Exception as e: # Otros errores inesperados
        return JsonResponse({'estado': 'error', 'mensaje': f'Error del servidor: {str(e)}'}, status=500)


@staff_member_required # Restringe la sincronización únicamente a usuarios staff/admin
def sincronizar_api_externa(request): # Importa y actualiza materiales desde la API externa configurada en settings
    url_api = settings.GLOBALBUILD_API_URL # Obtiene la URL de la API externa desde la configuración
    
    try:
        # 1. MEJORA 3 (Evitar colapsos): Petición con cabeceras y límite de 10 segundos
        req = urllib.request.Request(url_api) # Construye la solicitud HTTP
        req.add_header('User-Agent', 'HouseCountSimulator/1.0') # Identifica el cliente en la cabecera
        
        respuesta = urllib.request.urlopen(req, timeout=10.0) # Ejecuta la descarga con límite de 10 segundos
        datos_externos = json.loads(respuesta.read().decode('utf-8')) # Decodifica el cuerpo UTF-8 a estructura JSON
        
        # Verificamos que la API realmente haya devuelto una lista
        if not isinstance(datos_externos, list): # Valida la estructura raíz esperada
            return JsonResponse({'status': 'error', 'mensaje': 'Formato de API inválido: se esperaba una lista.'}, status=400)
            
        materiales_nuevos = 0 # Contador de registros insertados
        materiales_actualizados = 0 # Contador de registros actualizados
        
        for item in datos_externos: # Recorre cada material entregado por la API
            # 2. MEJORA 4 (Sanitización y validación defensiva)
            if not isinstance(item, dict): # Omite elementos malformados que no sean diccionarios
                continue # Si un elemento no es un objeto válido, lo saltamos
                
            # Validar nombre (obligatorio y limpio de espacios extra)
            nombre_raw = item.get('name') # Extrae el nombre original
            if not nombre_raw or not isinstance(nombre_raw, str): # Descarta registros sin nombre válido
                continue # Ignoramos registros corruptos sin nombre
            nombre_limpio = nombre_raw.strip()[:150] # Limitamos longitud por seguridad
            
            # Validar precio (asegurar que sea número positivo)
            precio_raw = item.get('price', 0) # Extrae el precio original
            try:
                precio_limpio = float(precio_raw) # Convierte el precio a número decimal
                if precio_limpio < 0: # Evita precios negativos
                    precio_limpio = 0
            except (ValueError, TypeError): # Si el precio no es numérico, lo establece en 0
                precio_limpio = 0 # Si mandan texto en el precio, lo forzamos a 0
                
            # Validar textos opcionales (categoría, dimensiones, unidad)
            cat_raw = item.get('category') # Extrae categoría opcional
            nombre_categoria = str(cat_raw).strip()[:100] if cat_raw else 'Extras' # Usa 'Extras' por defecto y limita a 100 chars
            
            dim_raw = item.get('dimensions') # Extrae dimensiones opcionales
            dimensiones_limpias = str(dim_raw).strip()[:100] if dim_raw else '' # Limpia y recorta a 100 chars
            
            uni_raw = item.get('unit') # Extrae unidad de medida opcional
            unidad_limpia = str(uni_raw).strip()[:50] if uni_raw else 'Unidad' # Usa 'Unidad' por defecto y limita a 50 chars
            
            # 3. Inserción o actualización segura en la Base de Datos
            categoria_obj, _ = CategoriaMaterial.objects.get_or_create(nombre=nombre_categoria) # Obtiene o crea la categoría en BD
            
            obj, creado = Material.objects.update_or_create( # Crea el material si no existe o actualiza coste/campos si ya existe
                nombre=nombre_limpio, 
                defaults={
                    'coste': precio_limpio,
                    'categoria': categoria_obj,
                    'dimensiones': dimensiones_limpias,
                    'unidad_medida': unidad_limpia
                }
            )
            
            if creado: # Incrementa el contador correspondiente
                materiales_nuevos += 1
            else:
                materiales_actualizados += 1
                
        return JsonResponse({ # Reporta éxito y totales de nuevos y actualizados
            'status': 'success', 
            'mensaje': f'Sincronización exitosa. Nuevos: {materiales_nuevos}, Actualizados: {materiales_actualizados}.'
        })
        
    except urllib.error.URLError as e: # Maneja timeouts o fallos de conectividad externa
        # Captura específicamente caídas de red o cuando se supera el timeout de 10s
        return JsonResponse({'status': 'error', 'mensaje': f'Tiempo de espera agotado o error de red: {str(e.reason)}'}, status=504)
    except Exception as e: # Captura cualquier error inesperado durante la sincronización
        return JsonResponse({'status': 'error', 'mensaje': str(e)}, status=500)