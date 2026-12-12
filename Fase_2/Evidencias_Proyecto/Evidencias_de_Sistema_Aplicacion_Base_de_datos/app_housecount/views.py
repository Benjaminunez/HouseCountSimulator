import json
import requests
import base64
import time
import re
import urllib.request
import urllib.error
import random
import os
from urllib.request import urlopen
from email.mime.image import MIMEImage

from django.core.files.base import ContentFile
from django.shortcuts import render, redirect
from django.contrib.auth.forms import UserCreationForm, AuthenticationForm
from django.contrib.auth import login, logout, authenticate
from django.contrib.auth.decorators import login_required, user_passes_test
from django.contrib import messages
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie
from django.utils import timezone
from django.utils.html import strip_tags
from django.core.mail import send_mail, EmailMultiAlternatives, EmailMessage
from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.admin.views.decorators import staff_member_required
from django.contrib.staticfiles import finders

from .models import ModeloCasa, Material, Habitacion, Proyecto3D, CategoriaMaterial, Avatar, CodigoRecuperacion, CasaPrefabricada


# --- Utilidades ---

def comprobacion_admin(user):
    return user.is_staff or user.is_superuser

def adjuntar_logo_correo(correo):
    ruta_logo = finders.find('imagen-galeria/logo_pagina.png')
    if not ruta_logo and getattr(settings, 'STATIC_ROOT', None):
        ruta_logo = os.path.join(settings.STATIC_ROOT, 'imagen-galeria/logo_pagina.png')

    if ruta_logo and os.path.exists(ruta_logo):
        with open(ruta_logo, 'rb') as f:
            logo = MIMEImage(f.read())
            logo.add_header('Content-ID', '<logo_housecount>')
            logo.add_header('Content-Disposition', 'inline', filename='logo_pagina.png')
            correo.attach(logo)


# --- Vistas de Navegación HTML ---

def inicio(request): 
    casas = CasaPrefabricada.objects.all().order_by('-fecha_creacion')[:6]
    return render(request, 'inicio.html', {'casas_prefabricadas': casas})

def contrucion(request): 
    return render(request, 'contrucion.html')

def creacion_de_casas(request): 
    return render(request, 'creacion_de_Casas.html')

def casas_modelo_1(request): 
    return render(request, 'casas_modelo_1.html')

def casas_rapidas(request):
    # 1. Cargamos los diseños registrados por el admin
    modelos = CasaPrefabricada.objects.all()

    # 2. Capturamos solo los filtros que mantuvimos en el HTML
    precio_max = request.GET.get('precio_max')
    m2_min = request.GET.get('m2_min')
    
    # 3. Filtramos usando los nombres exactos de los campos de CasaPrefabricada
    if precio_max:
        modelos = modelos.filter(costo_total__lte=precio_max)
    if m2_min:
        modelos = modelos.filter(area_cuadrada__gte=m2_min)

    # 4. Lógica de la API del mercado
    casas_mercado = []
    try:
        url_api = "https://gist.githubusercontent.com/Benjaminunez/b367b26daa23044dd9ee7ee14ad3a8e0/raw/casas_api.json"
        respuesta = requests.get(url_api, timeout=5)
        if respuesta.status_code == 200:
            casas_mercado = respuesta.json()
    except Exception as e:
        print(f"Error al conectar con la API: {e}")
    
    # 5. Pasamos todo al contexto
    context = {
        'modelos': modelos,
        'filtros': {
            'precio_max': precio_max or '',
            'm2_min': m2_min or '',
        },
        'casas_mercado': casas_mercado,
    }
        
    return render(request, 'casas_rapidas.html', context)


# --- API para Propiedades (Postman / Integraciones) ---

def casa_a_dict(casa):
    return {
        'id': casa.id,
        'nombre': casa.nombre,
        'metros_cuadrados': casa.metros_cuadrados,
        'habitaciones': casa.habitaciones,
        'banos': casa.banos,
        'descripcion': casa.descripcion,
        'precio': casa.precio,
        'imagen': casa.imagen.url if casa.imagen else None
    }

@csrf_exempt
def api_propiedades_unica(request):
    if request.method == 'GET':
        casa_id = request.GET.get('id')
        if casa_id:
            try:
                casa = ModeloCasa.objects.get(id=casa_id)
                return JsonResponse(casa_a_dict(casa), status=200)
            except ModeloCasa.DoesNotExist:
                return JsonResponse({'error': f'Propiedad con ID {casa_id} no encontrada'}, status=404)
        else:
            casas = ModeloCasa.objects.all()
            return JsonResponse({'propiedades': [casa_a_dict(c) for c in casas]}, status=200)

    elif request.method == 'POST':
        try:
            data = json.loads(request.body)
            if isinstance(data, list):
                casas_creadas = []
                for item in data:
                    casa = ModeloCasa.objects.create(
                        nombre=item.get('nombre'),
                        metros_cuadrados=item.get('metros_cuadrados'),
                        habitaciones=item.get('habitaciones'),
                        banos=item.get('banos'),
                        descripcion=item.get('descripcion'),
                        precio=item.get('precio')
                    )
                    casas_creadas.append(casa.id)
                return JsonResponse({'mensaje': f'Se crearon {len(casas_creadas)} propiedades.', 'ids': casas_creadas}, status=201)
            else:
                casa = ModeloCasa.objects.create(
                    nombre=data.get('nombre'),
                    metros_cuadrados=data.get('metros_cuadrados'),
                    habitaciones=data.get('habitaciones'),
                    banos=data.get('banos'),
                    descripcion=data.get('descripcion'),
                    precio=data.get('precio')
                )
                return JsonResponse({'mensaje': 'Propiedad creada exitosamente', 'id': casa.id}, status=201)
        except Exception as e:
            return JsonResponse({'error': str(e)}, status=400)

    elif request.method in ['PUT', 'PATCH']:
        try:
            data = json.loads(request.body)
            casa_id = data.get('id')
            if not casa_id:
                return JsonResponse({'error': 'Debes incluir el "id" en el JSON para actualizar'}, status=400)
                
            casa = ModeloCasa.objects.get(id=casa_id)
            casa.nombre = data.get('nombre', casa.nombre)
            casa.metros_cuadrados = data.get('metros_cuadrados', casa.metros_cuadrados)
            casa.habitaciones = data.get('habitaciones', casa.habitaciones)
            casa.banos = data.get('banos', casa.banos)
            casa.descripcion = data.get('descripcion', casa.descripcion)
            casa.precio = data.get('precio', casa.precio)
            casa.save()
            return JsonResponse({'mensaje': 'Propiedad actualizada exitosamente', 'propiedad': casa_a_dict(casa)}, status=200)
            
        except ModeloCasa.DoesNotExist:
            return JsonResponse({'error': 'Propiedad no encontrada'}, status=404)
        except Exception as e:
            return JsonResponse({'error': str(e)}, status=400)

    elif request.method == 'DELETE':
        try:
            casa_id = request.GET.get('id')
            if not casa_id:
                data = json.loads(request.body)
                casa_id = data.get('id')
                
            if not casa_id:
                return JsonResponse({'error': 'Debes enviar el id para eliminar'}, status=400)
                
            casa = ModeloCasa.objects.get(id=casa_id)
            casa.delete()
            return JsonResponse({'mensaje': f'Propiedad con ID {casa_id} eliminada exitosamente'}, status=200)
            
        except ModeloCasa.DoesNotExist:
            return JsonResponse({'error': 'Propiedad no encontrada'}, status=404)
        except Exception as e:
            return JsonResponse({'error': str(e)}, status=400)

    return JsonResponse({'error': 'Método no permitido'}, status=405)


# --- API para Materiales y Módulos 3D ---

@csrf_exempt
def api_materiales_3d(request):
    if request.method == 'GET':
        materiales = Material.objects.all()
        casas_db = CasaPrefabricada.objects.all() 
        
        lista_materiales = [
            {
                "id": mat.id,
                "nombre": mat.nombre,
                "coste": mat.coste,
                "textura_key": mat.nombre.split()[0].lower() if mat.nombre else "default",
                "archivo_3d": mat.archivo_3d.url if mat.archivo_3d and mat.archivo_3d.name else None,
                "imagen": mat.imagen.url if mat.imagen and mat.imagen.name else None,
                "categoria": mat.categoria.nombre if mat.categoria else "Sin Categoría"
            }
            for mat in materiales
        ]
            
        lista_casas = [
            {
                "id": casa.id,
                "nombre": casa.nombre,
                "descripcion": casa.descripcion,
                "area_cuadrada": casa.area_cuadrada, 
                "costo_total": casa.costo_total,    
                "datos_escena": casa.datos_escena, 
                "datos_camara": casa.datos_camara, 
                "imagen_captura": casa.imagen_captura.url if casa.imagen_captura and casa.imagen_captura.name else None 
            }
            for casa in casas_db
        ]
            
        return JsonResponse({
            "materiales": lista_materiales,
            "casas": lista_casas 
        }, safe=False)
        
    elif request.method == 'POST':
        try:
            body = json.loads(request.body)
            
            def crear_material(item):
                nombre_cat = item.get('categoria')
                cat_obj = None
                if nombre_cat:
                    cat_obj, _ = CategoriaMaterial.objects.get_or_create(nombre=nombre_cat)
                return Material.objects.create(
                    nombre=item.get('nombre'),
                    coste=item.get('coste', 0),
                    dimensiones=item.get('dimensiones', ''),
                    unidad_medida=item.get('unidad_medida', 'Unidad'),
                    categoria=cat_obj
                )

            if isinstance(body, list):
                creados = [crear_material(item).id for item in body]
                return JsonResponse({"mensaje": f"Se crearon {len(creados)} materiales exitosamente.", "ids": creados}, status=201)
            else:
                mat = crear_material(body)
                return JsonResponse({"mensaje": "Material creado exitosamente", "id": mat.id}, status=201)
                
        except Exception as e:
            return JsonResponse({"error": str(e)}, status=400)


# --- Autenticación de Usuarios ---

def registro(request):
    if request.method == 'POST':
        datos_post = request.POST.copy()
        
        if 'username' in datos_post:
            datos_post['username'] = datos_post['username'].replace(' ', '_')
            
        form = UserCreationForm(datos_post)
        correo = request.POST.get('email', '')
        avatar_base64 = request.POST.get('avatar_base64', '') 
        
        if form.is_valid():
            user = form.save(commit=False)
            if correo:
                user.email = correo
            user.save()
            
            avatar_file = request.FILES.get('avatar_file')
            
            if avatar_file:
                if avatar_file.name.lower().endswith(('.png', '.jpg', '.jpeg')):
                    Avatar.objects.create(usuario=user, imagen=avatar_file)
            
            elif avatar_base64 and ';base64,' in avatar_base64:
                try:
                    formato, imgstr = avatar_base64.split(';base64,')
                    ext = formato.split('/')[-1]
                    nombre_archivo = f"avatar_{user.username}.{ext}"
                    archivo_recuperado = ContentFile(base64.b64decode(imgstr), name=nombre_archivo)
                    Avatar.objects.create(usuario=user, imagen=archivo_recuperado)
                except Exception:
                    pass 
            
            login(request, user)
            messages.success(request, f"¡Bienvenido {user.username}! Tu cuenta ha sido creada.")
            return redirect('inicio')
        else:
            return render(request, 'inicioSesion/registroUser.html', {
                'form': form,
                'email_ingresado': correo,
                'avatar_base64': avatar_base64
            })
    else:
        form = UserCreationForm()
        
    return render(request, 'inicioSesion/registroUser.html', {'form': form})

def iniciar_sesion(request):
    if request.method == 'POST':
        datos_post = request.POST.copy()
        
        if 'username' in datos_post:
            datos_post['username'] = datos_post['username'].replace(' ', '_')
            
        form = AuthenticationForm(request, data=datos_post)
        
        if form.is_valid():
            username = form.cleaned_data.get('username')
            password = form.cleaned_data.get('password')
            user = authenticate(username=username, password=password)
            if user is not None:
                login(request, user)
                nombre_limpio = username.replace('_', ' ')
                messages.success(request, f"Has iniciado sesión como {nombre_limpio}.")
                return redirect('inicio')
        else:
            messages.error(request, "Usuario o contraseña incorrectos.")
    else:
        form = AuthenticationForm()
        
    return render(request, 'inicioSesion/loginUser.html', {'form': form})

def cerrar_sesion(request):
    logout(request)
    messages.info(request, "Has cerrado sesión exitosamente.")
    return redirect('inicio')


# --- Guardar / Cargar Escenas 3D ---

@csrf_exempt
def guardar_diseno(request):
    if request.method == 'POST':
        data = json.loads(request.body)
        
        proyecto_id = data.get('proyecto_id')
        
        # --- INICIO DE SANITIZACIÓN BACKEND ---
        nombre_crudo = data.get('nombre_proyecto', 'Sin Nombre')
        
        # 1. Quitar cualquier etiqueta HTML oculta (previene inyección de scripts)
        nombre_limpio = strip_tags(nombre_crudo)
        
        # 2. Refuerzo: eliminar caracteres que suelen usarse en inyecciones
        nombre_limpio = re.sub(r'[<>"\';=]', '', nombre_limpio)
        
        # 3. Limitar a 50 caracteres máximos y quitar espacios en los bordes
        nombre = nombre_limpio[:50].strip()
        
        # 4. Si después de limpiar quedó vacío, asignamos un valor por defecto
        if not nombre:
            nombre = 'Diseño sin nombre'
        # --- FIN DE SANITIZACIÓN BACKEND ---

        es_prefabricada = data.get('es_prefabricada', False)
        descripcion = data.get('descripcion', '') 
        
        parametros_guardado = {
            'nombre': nombre, # Usamos la variable sanitizada
            'costo_total': data.get('costo_total', 0),
            'datos_escena': data.get('datos_escena'),
            'datos_camara': data.get('datos_camara'),
        }

        captura_b64 = data.get('captura_base64')
        archivo_imagen = None
        nombre_archivo = None
        if captura_b64 and ';base64,' in captura_b64:
            format_str, imgstr = captura_b64.split(';base64,')
            ext = format_str.split('/')[-1]
            nombre_archivo = f"diseno_{nombre.replace(' ', '_')}_{int(time.time())}.{ext}"
            archivo_imagen = ContentFile(base64.b64decode(imgstr))
        
        if es_prefabricada and request.user.is_superuser:
            parametros_prefabricada = parametros_guardado.copy()
            parametros_prefabricada['descripcion'] = descripcion 
            
            if proyecto_id:
                CasaPrefabricada.objects.filter(id=proyecto_id).update(**parametros_prefabricada)
                if archivo_imagen:
                    obj = CasaPrefabricada.objects.get(id=proyecto_id)
                    obj.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(proyecto_id)
            else:
                nueva_casa = CasaPrefabricada.objects.create(**parametros_prefabricada)
                if archivo_imagen:
                    nueva_casa.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(nueva_casa.id)
            return JsonResponse({'estado': 'exito', 'id': obj_id})
            
        elif request.user.is_authenticated:
            parametros_guardado['usuario'] = request.user
            if proyecto_id:
                Proyecto3D.objects.filter(id=proyecto_id, usuario=request.user).update(**parametros_guardado)
                if archivo_imagen:
                    obj = Proyecto3D.objects.get(id=proyecto_id, usuario=request.user)
                    obj.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(proyecto_id)
            else:
                nuevo_proyecto = Proyecto3D.objects.create(**parametros_guardado)
                if archivo_imagen:
                    nuevo_proyecto.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(nuevo_proyecto.id)
            return JsonResponse({'estado': 'exito', 'id': obj_id})
            
        else:
            session_id = data.get('session_id')
            if not session_id:
                return JsonResponse({'estado': 'error', 'mensaje': 'Falta identificador de sesión para invitado'}, status=400)
                
            parametros_guardado['session_id'] = session_id
            if proyecto_id:
                Proyecto3D.objects.filter(id=proyecto_id, session_id=session_id).update(**parametros_guardado)
                if archivo_imagen:
                    obj = Proyecto3D.objects.get(id=proyecto_id, session_id=session_id)
                    obj.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(proyecto_id)
            else:
                nuevo_proyecto = Proyecto3D.objects.create(**parametros_guardado)
                if archivo_imagen:
                    nuevo_proyecto.imagen_captura.save(nombre_archivo, archivo_imagen, save=True)
                obj_id = str(nuevo_proyecto.id)
            return JsonResponse({'estado': 'exito', 'id': obj_id})

    return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido'}, status=405)

@ensure_csrf_cookie
def obtener_disenos(request):
    if not request.user.is_authenticated:
        return JsonResponse({'estado': 'error', 'mensaje': 'Debes iniciar sesión.'}, status=403)
    
    proyectos = Proyecto3D.objects.filter(usuario=request.user).order_by('-fecha_modificacion')
    
    lista = [
        {
            'id': p.id,
            'nombre': p.nombre,
            'costo_total': float(p.costo_total),
            'fecha': p.fecha_modificacion.strftime('%d/%m/%Y %H:%M'),
            'datos_escena': p.datos_escena,
            'datos_camara': p.datos_camara,
            'imagen_url': p.imagen_captura.url if p.imagen_captura else None,
            'area_cuadrada': float(p.area_cuadrada) if p.area_cuadrada else 0.0
        }
        for p in proyectos
    ]
        
    return JsonResponse({'estado': 'exito', 'disenos': lista})

@login_required
def eliminar_diseno(request):
    if request.method == 'POST':
        try:
            data = json.loads(request.body)
            proyecto_id = data.get('proyecto_id')
            
            if proyecto_id:
                proyecto = Proyecto3D.objects.get(id=proyecto_id, usuario=request.user)
                if proyecto.imagen_captura:
                    proyecto.imagen_captura.delete(save=False)
                proyecto.delete()
                
                return JsonResponse({'estado': 'exito', 'mensaje': 'Proyecto eliminado correctamente'})
                
        except Proyecto3D.DoesNotExist:
            return JsonResponse({'estado': 'error', 'mensaje': 'El proyecto no existe o no tienes permisos.'}, status=404)
        except Exception as e:
            return JsonResponse({'estado': 'error', 'mensaje': str(e)}, status=400)
            
    return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido'}, status=405)


# --- Recuperación de Contraseña ---

def recuperar_clave_correo(request):
    if request.method == 'POST':
        email = request.POST.get('email', '').strip()

        if not email:
            messages.error(request, "Por favor, ingresa un correo electrónico válido.")
            return render(request, 'recuperacion/solicitar_correo.html')

        user = User.objects.filter(email__iexact=email).first()

        if not user:
            messages.error(request, "No encontramos ninguna cuenta con ese correo electrónico.")
            return render(request, 'recuperacion/solicitar_correo.html')

        codigo = str(random.randint(100000, 999999))

        CodigoRecuperacion.objects.filter(usuario=user).delete()
        CodigoRecuperacion.objects.create(usuario=user, codigo=codigo)

        asunto = 'Código de Recuperación - HouseCount Simulator'
        cuerpo_texto = f'Hola {user.username},\n\nTu código de recuperación es: {codigo}\n\nEste código expirará en 15 minutos.'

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
        """

        correo = EmailMultiAlternatives(
            subject=asunto,
            body=cuerpo_texto,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[user.email],
        )
        correo.attach_alternative(cuerpo_html, "text/html")
        correo.mixed_subtype = 'related'
        adjuntar_logo_correo(correo)
        correo.send(fail_silently=False)

        request.session['reset_email'] = user.email
        return redirect('recuperar_clave_codigo')

    return render(request, 'recuperacion/solicitar_correo.html')

def recuperar_clave_codigo(request):
    email = request.session.get('reset_email')
    if not email:
        return redirect('recuperar_clave_correo')

    if request.method == 'POST':
        codigo_ingresado = request.POST.get('codigo')
        try:
            user = User.objects.get(email=email)
            registro = CodigoRecuperacion.objects.get(usuario=user, codigo=codigo_ingresado)
            
            tiempo_transcurrido = timezone.now() - registro.creado_en
            if tiempo_transcurrido.total_seconds() > 900:
                messages.error(request, "El código ha expirado. Solicita uno nuevo.")
                return redirect('recuperar_clave_correo')
                
            request.session['codigo_valido'] = True
            return redirect('recuperar_clave_nueva')
            
        except (User.DoesNotExist, CodigoRecuperacion.DoesNotExist):
            messages.error(request, "El código ingresado es incorrecto.")

    return render(request, 'recuperacion/ingresar_codigo.html', {'email': email})

def recuperar_clave_nueva(request):
    email = request.session.get('reset_email')
    
    if not email or not request.session.get('codigo_valido'):
        return redirect('recuperar_clave_correo')

    if request.method == 'POST':
        pass1 = request.POST.get('pass1')
        pass2 = request.POST.get('pass2')
        
        if pass1 == pass2 and len(pass1) >= 8:
            user = User.objects.get(email=email)
            user.set_password(pass1)
            user.save()
            
            CodigoRecuperacion.objects.filter(usuario=user).delete()
            del request.session['reset_email']
            del request.session['codigo_valido']
            
            messages.success(request, "¡Tu contraseña ha sido actualizada exitosamente! Ya puedes iniciar sesión.")
            return redirect('login')
        else:
            messages.error(request, "Las contraseñas no coinciden o tienen menos de 8 caracteres.")

    return render(request, 'recuperacion/nueva_clave.html')


# --- Edición de Perfil ---

@login_required
def editar_perfil(request):
    if request.method == 'POST':
        nuevo_username = request.POST.get('username', '').replace(' ', '_')
        nuevo_email = request.POST.get('email')
        nuevo_avatar = request.FILES.get('avatar')

        usuario = request.user
        usuario.username = nuevo_username
        usuario.email = nuevo_email
        
        if nuevo_avatar:
            avatar_obj, created = Avatar.objects.get_or_create(usuario=usuario)
            avatar_obj.imagen = nuevo_avatar
            avatar_obj.save()
            
        usuario.save()
        
        messages.success(request, '¡Tu perfil ha sido actualizado exitosamente!', extra_tags='success')
        
    ruta_anterior = request.META.get('HTTP_REFERER', 'inicio')
    return redirect(ruta_anterior)


# --- Correos de Contacto e Informes ---

def enviar_contacto(request):
    if request.method == 'POST':
        nombre = request.POST.get('user_name')
        correo_usuario = request.POST.get('user_email')
        mensaje = request.POST.get('message')

        asunto = f"Nuevo mensaje desde la Web de: {nombre}"
        cuerpo_texto = f"Mensaje de: {nombre}\nCorreo: {correo_usuario}\n\nMensaje:\n{mensaje}"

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
        """

        try:
            correo = EmailMultiAlternatives(
                subject=asunto,
                body=cuerpo_texto,
                from_email=settings.EMAIL_HOST_USER, 
                to=['housecountsimulator@gmail.com'], 
                reply_to=[correo_usuario] 
            )
            correo.attach_alternative(cuerpo_html, "text/html")
            correo.mixed_subtype = 'related'
            adjuntar_logo_correo(correo)
            correo.send(fail_silently=False)
            
            return JsonResponse({'status': 'success', 'mensaje': '¡Mensaje enviado con éxito! Te contactaremos pronto.'})
        except Exception as e:
            return JsonResponse({'status': 'error', 'mensaje': 'Hubo un error al enviar el mensaje. Intenta más tarde.'})
            
    return JsonResponse({'status': 'invalid', 'mensaje': 'Método no permitido.'})

@csrf_exempt
def obtener_casas_prefabricadas(request):
    if request.method == 'GET':
        casas = CasaPrefabricada.objects.all().order_by('-fecha_creacion')
        lista = [
            {
                'id': str(c.id),
                'nombre': c.nombre,
                'descripcion': c.descripcion,
                'costo_total': float(c.costo_total),
                'datos_escena': c.datos_escena,
                'datos_camara': c.datos_camara,
                'imagen_url': c.imagen_captura.url if c.imagen_captura else None,
                'area_cuadrada': float(c.area_cuadrada) if c.area_cuadrada else 0.0
            }
            for c in casas
        ]
        return JsonResponse({'estado': 'exito', 'disenos': lista})
    return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido'}, status=405)

@login_required
def enviar_informe_correo_view(request):
    if request.method == 'POST':
        if 'informe_pdf' in request.FILES:
            pdf_file = request.FILES['informe_pdf']
            usuario = request.user
            correo_destino = usuario.email
            
            asunto = f"Informe de Construcción - Proyecto de {usuario.username}"
            
            cuerpo_texto = f"Hola {usuario.username},\n\nAdjuntamos el informe detallado de tu proyecto generado desde el plano 3D.\n\nSaludos,\nEquipo de HouseCountSimulator."
            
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
            """
            
            try:
                correo = EmailMultiAlternatives(
                    subject=asunto,
                    body=cuerpo_texto,
                    from_email=settings.EMAIL_HOST_USER,
                    to=[correo_destino]
                )
                correo.attach_alternative(cuerpo_html, "text/html")
                adjuntar_logo_correo(correo)
                correo.attach(pdf_file.name, pdf_file.read(), 'application/pdf')
                correo.send(fail_silently=False)
                
                return JsonResponse({'status': 'success'})
            except Exception as e:
                return JsonResponse({'status': 'error', 'mensaje': 'Error al enviar el correo.'})
                
        return JsonResponse({'status': 'error', 'mensaje': 'No se recibió ningún archivo PDF adjunto.'})
        
    return JsonResponse({'status': 'invalid', 'mensaje': 'Método no permitido.'})


# --- API Administración de Materiales ---

@login_required
@user_passes_test(comprobacion_admin, login_url='/')
def api_agregar_material(request):
    if request.method == 'POST':
        try:
            data = json.loads(request.body)
            
            nombre = data.get('nombre')
            coste = data.get('coste', 0)
            dimensiones = data.get('dimensiones', '')
            unidad_medida = data.get('unidad_medida', 'Unidad')
            categoria_nombre = data.get('categoria')

            if not nombre:
                return JsonResponse({'estado': 'error', 'mensaje': 'El nombre del material es obligatorio.'}, status=400)

            # Buscamos la instancia de la categoría en la base de datos
            try:
                categoria_instancia = CategoriaMaterial.objects.get(nombre__iexact=categoria_nombre)
            except CategoriaMaterial.DoesNotExist:
                return JsonResponse({'estado': 'error', 'mensaje': f'La categoría "{categoria_nombre}" no existe en la base de datos.'}, status=400)

            # Crea el registro en la base de datos
            # Los campos imagen y archivo_3d quedarán vacíos hasta que se suban por el panel
            nuevo_material = Material.objects.create(
                nombre=nombre,
                coste=coste,
                dimensiones=dimensiones,
                unidad_medida=unidad_medida,
                categoria=categoria_instancia
            )

            return JsonResponse({
                'estado': 'exito',
                'mensaje': 'Material registrado en la base de datos correctamente.',
                'id': nuevo_material.id
            })

        except Exception as e:
            return JsonResponse({'estado': 'error', 'mensaje': f'Error del servidor: {str(e)}'}, status=500)
            
    return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido. Solo se acepta POST.'}, status=405)

@login_required
@user_passes_test(comprobacion_admin, login_url='/')
def api_listar_materiales(request):
    if request.method == 'GET':
        # Obtenemos todos los materiales y los pasamos a diccionario
        materiales = Material.objects.all().values(
            'id', 'nombre', 'coste', 'dimensiones', 'unidad_medida', 'categoria__nombre'
        ).order_by('-id') # Ordenados por el más nuevo primero
        
        return JsonResponse({
            'estado': 'exito', 
            'total': materiales.count(),
            'data': list(materiales)
        })


@login_required
@user_passes_test(comprobacion_admin, login_url='/')
def api_modificar_material(request):
    if request.method == 'POST':
        try:
            data = json.loads(request.body)
            material_id = data.get('id')
            
            if not material_id:
                return JsonResponse({'estado': 'error', 'mensaje': 'Se requiere el ID del material a modificar.'}, status=400)
                
            # Buscamos el material en la base de datos
            material = Material.objects.get(id=material_id)
            
            # Actualizamos los campos
            if 'nombre' in data: material.nombre = data['nombre']
            if 'coste' in data: material.coste = data['coste']
            if 'dimensiones' in data: material.dimensiones = data['dimensiones']
            if 'unidad_medida' in data: material.unidad_medida = data['unidad_medida']
            if 'categoria' in data:
                try:
                    categoria_instancia = CategoriaMaterial.objects.get(nombre__iexact=data['categoria'])
                    material.categoria = categoria_instancia
                except CategoriaMaterial.DoesNotExist:
                    return JsonResponse({'estado': 'error', 'mensaje': f'La categoría "{data["categoria"]}" no existe.'}, status=400)
                    
            material.save()
            return JsonResponse({'estado': 'exito', 'mensaje': 'Material actualizado correctamente.'})
            
        except Material.DoesNotExist:
            return JsonResponse({'estado': 'error', 'mensaje': 'El material con ese ID no existe.'}, status=404)
        except Exception as e:
            return JsonResponse({'estado': 'error', 'mensaje': f'Error del servidor: {str(e)}'}, status=500)
            
    return JsonResponse({'estado': 'error', 'mensaje': 'Método no permitido. Solo POST.'}, status=405)


@staff_member_required
def sincronizar_api_externa(request):
    url_api = settings.GLOBALBUILD_API_URL
    
    try:
        # 1. MEJORA 3 (Evitar colapsos): Petición con cabeceras y límite de 10 segundos
        req = urllib.request.Request(url_api)
        req.add_header('User-Agent', 'HouseCountSimulator/1.0')
        
        respuesta = urllib.request.urlopen(req, timeout=10.0)
        datos_externos = json.loads(respuesta.read().decode('utf-8'))
        
        # Verificamos que la API realmente haya devuelto una lista
        if not isinstance(datos_externos, list):
            return JsonResponse({'status': 'error', 'mensaje': 'Formato de API inválido: se esperaba una lista.'}, status=400)
            
        materiales_nuevos = 0
        
        for item in datos_externos:
            # 2. MEJORA 4 (Sanitización y validación defensiva)
            if not isinstance(item, dict):
                continue # Si un elemento no es un objeto válido, lo saltamos
                
            # Validar nombre (obligatorio y limpio de espacios extra)
            nombre_raw = item.get('name')
            if not nombre_raw or not isinstance(nombre_raw, str):
                continue # Ignoramos registros corruptos sin nombre
            nombre_limpio = nombre_raw.strip()[:150] # Limitamos longitud por seguridad
            
            # Validar precio (asegurar que sea número positivo)
            precio_raw = item.get('price', 0)
            try:
                precio_limpio = float(precio_raw)
                if precio_limpio < 0:
                    precio_limpio = 0
            except (ValueError, TypeError):
                precio_limpio = 0 # Si mandan texto en el precio, lo forzamos a 0
                
            # Validar textos opcionales (categoría, dimensiones, unidad)
            cat_raw = item.get('category')
            nombre_categoria = str(cat_raw).strip()[:100] if cat_raw else 'Extras'
            
            dim_raw = item.get('dimensions')
            dimensiones_limpias = str(dim_raw).strip()[:100] if dim_raw else ''
            
            uni_raw = item.get('unit')
            unidad_limpia = str(uni_raw).strip()[:50] if uni_raw else 'Unidad'
            
            # 3. Inserción segura en la Base de Datos
            categoria_obj, _ = CategoriaMaterial.objects.get_or_create(nombre=nombre_categoria)
            
            obj, creado = Material.objects.get_or_create(
                nombre=nombre_limpio, 
                defaults={
                    'coste': precio_limpio,
                    'categoria': categoria_obj,
                    'dimensiones': dimensiones_limpias,
                    'unidad_medida': unidad_limpia
                }
            )
            
            if creado:
                materiales_nuevos += 1
                
        return JsonResponse({
            'status': 'success', 
            'mensaje': f'Sincronización exitosa. Se agregaron {materiales_nuevos} materiales nuevos a la DB.'
        })
        
    except urllib.error.URLError as e:
        # Captura específicamente caídas de red o cuando se supera el timeout de 10s
        return JsonResponse({'status': 'error', 'mensaje': f'Tiempo de espera agotado o error de red: {str(e.reason)}'}, status=504)
    except Exception as e:
        return JsonResponse({'status': 'error', 'mensaje': str(e)}, status=500)