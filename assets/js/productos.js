import $ from 'jquery';
import { lenguajeDataTableEs } from './helpers/datatable-espanol.js';
import { crearMarkupSkeletonDataTable } from './helpers/datatable-skeleton.js';
import { successAlert, errorAlert, confirmActionAlert } from './helpers/alerts.js';
import { obtenerPatron, validarCampo } from './helpers/expresiones.js';
import { limpiarValidaciones, configurarValidacionEnVivo, obtenerFeedback } from './helpers/validaciones.js';

const CONFIG_TALLAS = {
    Ropa: {
        tallas: ['s', 'm', 'l', 'xl', 'xxl'],
        lblPrenda: 'Tipo de Prenda',
        placeholderPrenda: 'Ej: Camiseta, Camisa, Pantalón',
        placeholderMaterial: 'Ej: Algodón, Poliéster, Lino',
        lblTalla: 'Tallas disponibles (Ropa)'
    },
    Accesorio: {
        tallas: ['pequeño', 'mediano', 'grande', 'extragrande'],
        lblPrenda: 'Tipo de Accesorio',
        placeholderPrenda: 'Ej: Bolso, Gorra, Mochila, Cartera',
        placeholderMaterial: 'Ej: Cuero, Lona, Sintético, Metal',
        lblTalla: 'Tamaños / Medidas (Accesorio)'
    }
};

const CAMPOS_TIPO = {
    reg: {
        label: 'reg_lbl_subtipo',
        prenda: 'reg_tipo_de_prenda',
        material: 'reg_detalle_material',
        tallaLabel: 'reg_lbl_talla',
        contenedor: 'reg_contenedor_tallas',
        colores: 'reg_contenedor_colores',
        entradaColor: 'reg_color_entrada'
    },
    edit: {
        label: 'edit_lbl_subtipo',
        prenda: 'edit_activo_tipo_de_prenda',
        material: 'edit_activo_detalle_material',
        tallaLabel: 'edit_lbl_talla',
        contenedor: 'edit_contenedor_tallas',
        colores: 'edit_contenedor_colores',
        entradaColor: 'edit_activo_color_entrada'
    }
};

const ALTO_COLAPSADO_COLORES = '34px';
const ALTO_SCROLL_COLORES = '112px';

$(function () {
    const URL = 'index.php?controller=producto';
    let tabla = null;
    let verInactivos = false;

    const REGLAS = {
        nombre_producto: {
            patron: obtenerPatron('producto'),
            mensaje: 'El nombre del producto debe tener entre 3 y 150 caracteres.',
            mensajeVacio: 'El nombre del producto es obligatorio.'
        },
        tipo_de_prenda: {
            patron: obtenerPatron('detalleProducto'),
            mensaje: 'El tipo de prenda o accesorio contiene caracteres no válidos.',
            mensajeVacio: 'El tipo de prenda o accesorio es obligatorio.'
        },
        detalle_material: {
            patron: obtenerPatron('detalleProducto'),
            mensaje: 'El detalle del material contiene caracteres no válidos.',
            mensajeVacio: 'El detalle del material es obligatorio.'
        },
        color_entrada: {
            patron: obtenerPatron('detalleProducto'),
            mensaje: 'El color contiene caracteres no válidos.',
            mensajeVacio: 'El color es obligatorio.'
        },
        tipo_de_producto: { mensajeVacio: 'Seleccione un tipo de producto.' }
    };

    const FORMS = {
        registro: { form: '#formRegistrarProducto', prefijo: 'reg', modal: 'modalRegistrarProducto', titulo: '¡Registrado!', reiniciar: true },
        edicion: { form: '#formEditarActivo', prefijo: 'edit', modal: 'modalEditarActivo', titulo: '¡Actualizado!', reiniciar: false }
    };

    const escapar = (texto) => $('<div>').text(texto ?? '').html();
    const activo = (producto) => String(producto.status_producto || '').trim().toLowerCase() === 'activo';
    const recargar = (reiniciar) => tabla.ajax.reload(null, Boolean(reiniciar));
    const etiquetasColumnas = ['ID', 'Nombre', 'Tipo', 'Subtipo / Prenda', 'Material', 'Color', 'Tallas / Medidas', 'Estado', 'Acciones'];

    function feedbackColorSeguro($input) {
        const $grupo = $input.closest('.input-group');
        const $base = $grupo.length ? $grupo : $input;
        const idFeedback = 'fb_' + ($input.attr('id') || 'color');
        let $fb = $('#' + idFeedback);

        if (!$fb.length) {
            $fb = $('<div>', {
                id: idFeedback,
                class: 'small mt-1',
                style: 'display: none; color: #dc3545;'
            });
            $base.after($fb);
        }

        // Oculta cualquier feedback nativo/helper que caiga dentro del input-group
        if ($grupo.length) {
            $grupo.find('.invalid-feedback, .valid-feedback, [id*="feedback"]').hide();
        }
        obtenerFeedback($input).text('').hide();

        return $fb;
    }

    function mostrarErrorColor($input, mensaje) {
        const $fb = feedbackColorSeguro($input);
        $input.addClass('is-invalid');
        $fb.text(mensaje).css('color', '#dc3545').show();
    }

    function limpiarErrorColor($input) {
        const $fb = feedbackColorSeguro($input);
        $input.removeClass('is-invalid');
        $fb.text('').hide();
    }

    function deFila($boton) {
        const fila = tabla.row($boton.closest('tr'));
        return fila && fila.data() ? fila.data() : null;
    }

    function boton(clases, icono, alt, id) {
        return `<button type="button" class="${clases}" data-id="${escapar(id)}" title="${alt}">` +
            `<i class="bi ${icono}"></i></button>`;
    }

    function reactivar(id) {
        return `<button type="button" class="btn btn-sm btn-outline-warning btnEditarActivo" data-id="${escapar(id)}" title="Editar y reactivar">` +
            '<i class="bi bi-pencil-square"></i></button>';
    }

    function badgeEstado(valor) {
        return activo({ status_producto: valor })
            ? '<span class="badge bg-success">Activo</span>'
            : '<span class="badge bg-danger">Inactivo</span>';
    }

    function badgeColores(colores, fallbackTexto = '', limite = 3) {
        let lista = Array.isArray(colores) ? colores : [];
        if (!lista.length && fallbackTexto) {
            lista = String(fallbackTexto).split(',').map((c) => c.trim()).filter(Boolean);
        }
        if (!lista.length) return '<span class="text-muted small">N/A</span>';

        const ocultosCount = Math.max(0, lista.length - limite);
        const renderBadge = (color) =>
            `<span class="badge bg-secondary px-2 py-1" style="max-width: 100%; overflow-wrap: anywhere;">${escapar(color)}</span>`;

        let html = '<div class="d-flex flex-column align-items-start gap-1" style="max-width: 240px;">';
        html += `<div class="lista-colores-scroll d-flex flex-wrap align-items-center gap-1 w-100" ` +
                `data-scroll-activo="0" style="max-height: ${ALTO_COLAPSADO_COLORES}; overflow: hidden; padding-right: 2px;">` +
                `${lista.map(renderBadge).join('')}</div>`;

        if (ocultosCount > 0) {
            html += `<button type="button" class="badge bg-light text-dark border px-2 py-1 btn-toggle-colores" ` +
                    `data-extra="${ocultosCount}" title="${escapar(lista.slice(limite).join(', '))}" style="cursor: pointer;">` +
                    `+${ocultosCount} más</button>`;
        }

        html += '</div>';
        return html;
    }

    function badgeTallas(tallas) {
        const lista = Array.isArray(tallas) ? tallas : [];
        if (!lista.length) return '<span class="text-muted small">Sin tallas</span>';

        return '<div class="d-flex flex-wrap gap-1">' + $.map(lista, (talla) =>
            '<span class="badge bg-light text-primary border px-2 py-1 text-break" style="text-transform: uppercase; max-width: 100%;">' +
            escapar(talla) + '</span>').join('') + '</div>';
    }

    function acciones(producto) {
        const botones = activo(producto)
            ? boton('btn btn-sm btn-outline-primary btnEditarActivo me-1', 'bi-pencil-square', 'Editar Producto', producto.id_producto) +
              boton('btn btn-sm btn-outline-danger btnCambiarEstado', 'bi-trash3-fill', 'Inactivar Producto', producto.id_producto)
            : reactivar(producto.id_producto);

        return '<div class="text-center">' + botones + '</div>';
    }

    async function peticion(url, datos, titulo) {
        try {
            const respuesta = await $.ajax({ url, type: 'POST', dataType: 'json', data: datos });

            if (respuesta.status !== 'success') {
                await errorAlert('Error', respuesta.message || 'No se pudo completar la operación.');
                return null;
            }

            await successAlert(titulo, respuesta.message);
            return respuesta;
        } catch (error) {
            await errorAlert('Error', 'No se pudo conectar con el servidor.');
            return null;
        }
    }

    function validarFormularioProducto($form) {
        let valido = true;

        $form.find('input, select').each(function () {
            const $el = $(this);
            if ($el.hasClass('input-nuevo-color')) {
                const prefijo = $el.attr('id')?.startsWith('edit_') ? 'edit' : 'reg';
                const tieneChips = $('#' + CAMPOS_TIPO[prefijo].colores + ' input[name="colores[]"]').length > 0;
                if (!$el.val().trim() && tieneChips) {
                    $el.removeClass('is-valid');
                    limpiarErrorColor($el);
                    return;
                }
            }

            if (!validarCampoProducto($el)) valido = false;
        });

        return valido;
    }

    function validarCampoProducto($campo) {
        const campo = String($campo.attr('id') || '').replace(/^(?:reg_|edit_activo_)/, '');
        if (campo === 'color_entrada') {
            const raw = String($campo.val() || '').trim();
            if (!raw) {
                limpiarErrorColor($campo);
                return true;
            }
            const patron = obtenerPatron('detalleProducto');
            const candidatos = raw.split(/[,;\r\n]+/).map((c) => c.trim()).filter(Boolean);
            const invalido = candidatos.some((c) => patron && !patron.test(c));
            if (invalido) {
                mostrarErrorColor($campo, REGLAS.color_entrada.mensaje);
                return false;
            }
            limpiarErrorColor($campo);
            return true;
        }
        return REGLAS[campo] ? validarCampo($campo, REGLAS[campo]) : true;
    }

    function obtenerColoresSeleccionados(prefijo) {
        const campos = CAMPOS_TIPO[prefijo];
        return $('#' + campos.colores + ' input[name="colores[]"]').map(function () {
            return $(this).val();
        }).get();
    }

    function validarColores(config) {
        const campos = CAMPOS_TIPO[config.prefijo];
        const $contenedor = $('#' + campos.colores);
        const $entrada = $('#' + campos.entradaColor);
        if (!$contenedor.length) return true;

        const cantidad = obtenerColoresSeleccionados(config.prefijo).length;
        $contenedor.attr('data-tocado', '1');

        if (cantidad > 0) {
            $contenedor.removeClass('is-invalid');
            if (!$entrada.val().trim()) {
                limpiarErrorColor($entrada);
            }
            return true;
        }

        $contenedor.addClass('is-invalid');
        mostrarErrorColor($entrada, 'Agregue al menos un color para el producto.');
        return false;
    }

    function agregarChipColor(prefijo, valorColor) {
        const campos = CAMPOS_TIPO[prefijo];
        const $contenedor = $('#' + campos.colores);
        if (!$contenedor.length) return;

        const partes = String(valorColor || '')
            .split(/[,;\r\n]+/)
            .map((c) => c.trim())
            .filter(Boolean);

        const existentes = new Set(
            obtenerColoresSeleccionados(prefijo).map((c) => c.toLowerCase())
        );

        const patron = obtenerPatron('detalleProducto');

        partes.forEach((color) => {
            if (patron && !patron.test(color)) return;
            const clave = color.toLowerCase();
            if (existentes.has(clave)) return;
            existentes.add(clave);

            const $chip = $('<span>', {
                class: 'badge bg-primary d-inline-flex align-items-center gap-1 px-2 py-2'
            });

            const $texto = $('<span>', { text: color });
            const $inputOculto = $('<input>', {
                type: 'hidden',
                name: 'colores[]',
                value: color
            });

            const $btnQuitar = $('<button>', {
                type: 'button',
                class: 'btn-close btn-close-white ms-1 btn-quitar-color',
                style: 'font-size: 0.65rem;',
                'aria-label': 'Quitar color',
                title: 'Quitar color'
            });

            $chip.append($texto, $inputOculto, $btnQuitar);
            $contenedor.append($chip);
        });

        validarColores(prefijo === 'edit' ? FORMS.edicion : FORMS.registro);
    }

    function procesarEntradaColor($input) {
        const prefijo = $input.attr('id')?.startsWith('edit_') ? 'edit' : 'reg';
        const config = prefijo === 'edit' ? FORMS.edicion : FORMS.registro;
        const raw = $input.val().trim();

        if (!raw) {
            validarColores(config);
            return;
        }

        const patron = obtenerPatron('detalleProducto');
        const candidatos = raw.split(/[,;\r\n]+/).map((c) => c.trim()).filter(Boolean);
        const invalidos = candidatos.filter((c) => patron && !patron.test(c));

        if (invalidos.length) {
            mostrarErrorColor($input, REGLAS.color_entrada.mensaje);
            return;
        }

        agregarChipColor(prefijo, raw);
        $input.val('').removeClass('is-valid');
        limpiarErrorColor($input);
    }

    function validarTallas(config) {
        const contenedor = config.prefijo === 'reg' ? 'reg_contenedor_tallas' : 'edit_contenedor_tallas';
        const $contenedor = $('#' + contenedor);
        if (!$contenedor.length) return true;

        const seleccionadas = $contenedor.find('input[name="tallas[]"]:checked').length;
        const $feedback = obtenerFeedback($contenedor);
        $contenedor.attr('data-tocado', '1');

        if (seleccionadas > 0) {
            $contenedor.removeClass('is-invalid');
            $feedback.text('').hide();
            return true;
        }

        $contenedor.addClass('is-invalid');
        $feedback.text('Seleccione al menos una talla o medida.').css('color', '#dc3545').show();
        return false;
    }

    function actualizarCamposPorTipo(prefijo, tipo, tallasSeleccionadas = []) {
        const campos = CAMPOS_TIPO[prefijo];
        const config = CONFIG_TALLAS[String(tipo || '').toLowerCase().includes('accesorio') ? 'Accesorio' : 'Ropa'];

        $('#' + campos.label).text(config.lblPrenda);
        $('#' + campos.prenda).attr('placeholder', config.placeholderPrenda);
        $('#' + campos.material).attr('placeholder', config.placeholderMaterial);
        $('#' + campos.tallaLabel).text(config.lblTalla);

        const $contenedor = $('#' + campos.contenedor);
        if (!$contenedor.length) return;

        $contenedor.empty();

        $.each(config.tallas, function (indice, talla) {
            const id = `${prefijo}_talla_${indice}_${talla}`;
            const marcada = $.grep(tallasSeleccionadas, (seleccionada) =>
                String(seleccionada).toLowerCase() === talla.toLowerCase()).length > 0;

            $contenedor.append(
                $('<input>', { type: 'checkbox', class: 'btn-check', name: 'tallas[]', id, value: talla, autocomplete: 'off' })
                    .prop('checked', marcada),
                $('<label>', {
                    class: 'btn btn-outline-success btn-sm rounded-pill px-3 py-1 fw-semibold',
                    for: id,
                    text: talla.toUpperCase()
                })
            );
        });
    }

    function obtenerTallasSeleccionadas(prefijo) {
        const campos = CAMPOS_TIPO[prefijo];
        return $('#' + campos.contenedor + ' input[name="tallas[]"]:checked').map(function () {
            return $(this).val();
        }).get();
    }

    function limpiarFormularioCrear() {
        const $form = $('#formRegistrarProducto');
        $form[0].reset();
        limpiarValidaciones($form);
        limpiarErrorColor($('#reg_color_entrada'));
        $('#reg_contenedor_colores').empty().removeAttr('data-tocado');
        $('#reg_tipo_de_producto').val('Ropa');
        actualizarCamposPorTipo('reg', 'Ropa');
    }

    async function guardarProducto(config) {
        const $form = $(config.form);
        const campos = CAMPOS_TIPO[config.prefijo];
        const $entradaColor = $('#' + campos.entradaColor);

        if ($entradaColor.length && $entradaColor.val().trim() !== '') {
            procesarEntradaColor($entradaColor);
        }

        limpiarValidaciones($form);

        if (!validarFormularioProducto($form)) {
            return errorAlert('Datos inválidos', 'Revise los campos marcados en rojo.');
        }

        if (!validarColores(config)) {
            return errorAlert('Color requerido', 'Debe agregar al menos un color para el producto.');
        }

        if (!validarTallas(config)) {
            return errorAlert('Talla requerida', 'Debe seleccionar al menos una talla o medida para el producto.');
        }

        const respuesta = await peticion(URL + '&action=guardar', $form.serialize(), config.titulo);
        if (!respuesta) return;

        $('#' + config.modal).modal('hide');
        recargar(config.reiniciar);
    }

    async function cambiarEstado(id, estado, modal, titulo) {
        const respuesta = await peticion(URL + '&action=cambiarEstado', { id_producto: id, status_producto: estado }, titulo);
        if (!respuesta) return;

        if (modal) $('#' + modal).modal('hide');
        recargar();
    }

    // Validación en tiempo real
    configurarValidacionEnVivo('#modalRegistrarProducto, #modalEditarActivo', validarCampoProducto);

    // Activar / desactivar barra de scroll sin desplegar hacia abajo
    $('#tablaProductos tbody').on('click', '.btn-toggle-colores', function () {
        const $btn = $(this);
        const $lista = $btn.siblings('.lista-colores-scroll');
        const activoScroll = $lista.attr('data-scroll-activo') === '1';

        if (activoScroll) {
            $lista.attr('data-scroll-activo', '0').css({
                'max-height': ALTO_COLAPSADO_COLORES,
                overflow: 'hidden'
            }).scrollTop(0);
            $btn.text('+' + $btn.data('extra') + ' más');
        } else {
            $lista.attr('data-scroll-activo', '1').css({
                'max-height': ALTO_SCROLL_COLORES,
                'overflow-y': 'auto',
                'overflow-x': 'hidden'
            });
            $btn.text('Ocultar scroll');
        }
        if (tabla) tabla.columns.adjust();
    });

    // Agregar colores con Enter o coma y botón Agregar
    $('#modalRegistrarProducto, #modalEditarActivo').on('keydown', '.input-nuevo-color', function (e) {
        if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            procesarEntradaColor($(this));
        }
    });

    $('#modalRegistrarProducto, #modalEditarActivo').on('click', '.btn-agregar-color', function () {
        const prefijo = $(this).data('prefijo');
        const $input = $('#' + CAMPOS_TIPO[prefijo].entradaColor);
        procesarEntradaColor($input);
        $input.trigger('focus');
    });

    // Quitar chip de color
    $('#modalRegistrarProducto, #modalEditarActivo').on('click', '.btn-quitar-color', function () {
        const $chip = $(this).closest('.badge');
        const prefijo = $chip.closest('#modalEditarActivo').length ? 'edit' : 'reg';
        $chip.remove();
        validarColores(prefijo === 'edit' ? FORMS.edicion : FORMS.registro);
    });

    // Las tallas se validan aparte porque son casillas generadas dinámicamente
    $('#modalRegistrarProducto, #modalEditarActivo').on('change', 'input[name="tallas[]"]', function () {
        const config = $(this).closest('#modalEditarActivo').length ? FORMS.edicion : FORMS.registro;
        validarTallas(config);
    });

    // Activos / inhabilitados
    $('#btnAlternarEstado').on('click', function () {
        verInactivos = !verInactivos;
        $('#txtBotonEstado').text(verInactivos ? 'Ver Activos' : 'Ver inhabilitados');
        if (verInactivos) {
            $(this).removeClass('btn-outline-secondary').addClass('btn-secondary');
            $('#iconoEstado').removeClass('bi-eye-slash-fill').addClass('bi-eye-fill');
            $('#tituloVista').text('Productos Inhabilitados');
        } else {
            $(this).removeClass('btn-secondary').addClass('btn-outline-secondary');
            $('#iconoEstado').removeClass('bi-eye-fill').addClass('bi-eye-slash-fill');
            $('#tituloVista').text('Catálogo de Productos');
        }
        recargar(true);
    });

    // Cambios de tipo y selección de tallas
    $('#reg_tipo_de_producto').on('change', function () {
        actualizarCamposPorTipo('reg', this.value);
        if ($('#reg_contenedor_tallas').attr('data-tocado') === '1') validarTallas(FORMS.registro);
    });

    $('#edit_activo_tipo_de_producto').on('change', function () {
        actualizarCamposPorTipo('edit', this.value, obtenerTallasSeleccionadas('edit'));
        if ($('#edit_contenedor_tallas').attr('data-tocado') === '1') validarTallas(FORMS.edicion);
    });

    $('#modalRegistrarProducto, #modalEditarActivo').on('click', '.btnSeleccionarTallas, .btnLimpiarTallas', function () {
        const $boton = $(this);
        const marcar = $boton.hasClass('btnSeleccionarTallas');
        const prefijo = $boton.data('prefijo');
        $('#' + prefijo + '_contenedor_tallas input[name="tallas[]"]').prop('checked', marcar);
        validarTallas(prefijo === 'reg' ? FORMS.registro : FORMS.edicion);
    });

    // Registrar
    $('#modalRegistrarProducto').on('show.bs.modal hidden.bs.modal', limpiarFormularioCrear);

    $('#formRegistrarProducto').on('submit', function (e) {
        e.preventDefault();
        guardarProducto(FORMS.registro);
    });

    // Editar (activo o inactivo: guardar también reactiva)
    $('#tablaProductos tbody').on('click', '.btnEditarActivo', function () {
        const producto = deFila($(this));
        if (!producto) return;

        $('#edit_activo_id_producto').val(producto.id_producto);
        $('#edit_activo_nombre_producto').val(producto.nombre_producto);
        $('#edit_activo_tipo_de_producto').val(producto.tipo_de_producto);
        $('#edit_activo_tipo_de_prenda').val(producto.tipo_de_prenda);
        $('#edit_activo_detalle_material').val(producto.detalle_material);
        $('#edit_activo_status_producto').val(producto.status_producto || 'activo');
        $('#edit_activo_color_entrada').val('');
        limpiarErrorColor($('#edit_activo_color_entrada'));
        $('#edit_contenedor_colores').empty().removeAttr('data-tocado');
        limpiarValidaciones('#formEditarActivo');

        const colores = Array.isArray(producto.colores_array) && producto.colores_array.length
            ? producto.colores_array
            : String(producto.color || '').split(',').map((c) => c.trim()).filter(Boolean);

        colores.forEach((c) => agregarChipColor('edit', c));

        actualizarCamposPorTipo('edit', producto.tipo_de_producto, producto.tallas_array || []);
        $('#modalEditarActivo').modal('show');
    });

    $('#formEditarActivo').on('submit', function (e) {
        e.preventDefault();
        guardarProducto(FORMS.edicion);
    });

    // Inactivar
    $('#tablaProductos tbody').on('click', '.btnCambiarEstado', async function () {
        const producto = deFila($(this));
        if (!producto) return;

        const confirmacion = await confirmActionAlert(
            '¿Inactivar producto?',
            'El producto "' + producto.nombre_producto + '" y sus variantes pasarán a la sección de inhabilitados.'
        );

        if (confirmacion.isConfirmed) await cambiarEstado(producto.id_producto, 'inactivo', null, '¡Inactivado!');
    });

    // Editar / reactivar inactivo
    $('#tablaProductos tbody').on('click', '.btnEditarInactivo', function () {
        const producto = deFila($(this));
        if (!producto) return;

        $('#edit_inactivo_id_producto').val(producto.id_producto);
        $('#edit_inactivo_nombre').val(producto.nombre_producto);
        $('#edit_inactivo_status').val('inactivo');
        $('#modalEditarInactivo').modal('show');
    });

    $('#btnGuardarEdicionInactivo').on('click', async function () {
        const id = $('#edit_inactivo_id_producto').val();
        const estado = $('#edit_inactivo_status').val();

        if (estado === 'inactivo') {
            $('#modalEditarInactivo').modal('hide');
            return;
        }

        const confirmacion = await confirmActionAlert('¿Reactivar producto?', 'El producto volverá a estar activo en el catálogo.');
        if (confirmacion.isConfirmed) await cambiarEstado(id, estado, 'modalEditarInactivo', '¡Reactivado!');
    });

    // Tabla
    tabla = $('#tablaProductos').DataTable({
        ajax: {
            url: URL + '&action=listarProductosAjax',
            dataSrc: (json) => $.grep(json && json.productos ? json.productos : [], (producto) => verInactivos ? !activo(producto) : activo(producto))
        },
        columns: [
            { data: 'id_producto', render: (id, tipo) => tipo === 'display' ? `<code>#${escapar(id)}</code>` : id },
            { data: 'nombre_producto', className: 'fw-bold text-dark', render: escapar },
            { data: 'tipo_de_producto', render: escapar },
            { data: 'tipo_de_prenda', render: (valor) => escapar(valor || 'N/A') },
            { data: 'detalle_material', render: (valor) => escapar(valor || 'N/A') },
            {
                data: 'colores_array',
                render: (colores, tipo, fila) => {
                    if (tipo !== 'display') {
                        return Array.isArray(colores) ? colores.join(', ') : (fila.color || '');
                    }
                    return badgeColores(colores, fila.color, 3);
                }
            },
            { data: 'tallas_array', render: badgeTallas },
            { data: 'status_producto', render: badgeEstado },
            { data: null, orderable: false, render: acciones }
        ],
        columnDefs: [
            { targets: 0, type: 'num' },
            { targets: [5, 6, 8], orderable: false }
        ],
        processing: true,
        language: {
            ...lenguajeDataTableEs,
            processing: crearMarkupSkeletonDataTable($('#tablaProductos thead th').length)
        },
        pageLength: 10,
        responsive: true,
        createdRow: (fila) => {
            $('td', fila).each(function (indice) {
                $(this).attr('data-label', etiquetasColumnas[indice]);
            });
        },
        dom: '<"row mb-3"<"col-md-6"l><"col-md-6 text-end"f>>rt<"row mt-3"<"col-md-6"i><"col-md-6"p>>',
        order: [[0, 'desc']]
    });
});
