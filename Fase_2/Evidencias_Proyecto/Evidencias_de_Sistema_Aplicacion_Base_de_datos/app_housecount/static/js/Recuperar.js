document.addEventListener('DOMContentLoaded', () => {
    const toggleButtons = document.querySelectorAll('.btn-toggle-password');

    toggleButtons.forEach((button) => {
        button.addEventListener('click', () => {
            const wrapper = button.closest('.input-password-wrapper');
            const input = wrapper.querySelector('input');
            const ojoAbierto = button.querySelector('.icono-ojo-abierto');
            const ojoCerrado = button.querySelector('.icono-ojo-cerrado');

            const esPassword = input.type === 'password';
            input.type = esPassword ? 'text' : 'password';

            ojoAbierto.style.display = esPassword ? 'none' : 'block';
            ojoCerrado.style.display = esPassword ? 'block' : 'none';

            const etiqueta = esPassword ? 'Ocultar contraseña' : 'Mostrar contraseña';
            button.setAttribute('aria-label', etiqueta);
            button.setAttribute('title', etiqueta);

            input.focus();
        });
    });
});