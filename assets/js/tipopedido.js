import $ from 'jquery';
import { lenguajeDataTableEs } from './helpers/datatable-espanol.js';
import { crearMarkupSkeletonDataTable } from './helpers/datatable-skeleton.js';
import { soloLetrasTeclado } from './helpers/validaciones.js';
import { successAlert, errorAlert, confirmDeleteAlert } from './helpers/alerts.js';
import { validar, marcarCampo } from './helpers/expresiones.js';

$(document).ready(function () {
    let tablaDataTable = null;
    let verEliminados = false;
    let bloqueandoValidacion = false;
    let guardandoSolicitud = false;
    let tokenVerificacion = 0;

    const urlModulo = 'index.php?controller=tipoPedido&action=listar';
    const MENSAJE_NOMBRE = 'El nombre debe contener únicamente letras, números y espacios, entre 3 y 50 caracteres.';
    const MENSAJE_DUPLICADO = 'El tipo de pedido ya se encuentra registrado.';

    const estadoDuplicados = new Map();
    const timersDebounce = new Map();

    function escaparHTML(texto) {
        return $('<div>').text(texto ?? '').html();
    }

    function obtenerClaveCampo($input) {
        return $input.attr('id') || $input.attr('name') || '';
    }

    function obtenerFeedbackUnico($input) {
        const clave = obtenerClaveCampo($input);
        const selector = clave ? `.feedback-validacion[data-campo="${clave}"]` : null;
        let $feedback = selector ? $(selector) : $input.next('.feedback-validacion');

        if ($feedback.length > 1) {
            $feedback.slice(1).remove();
            $feedback = $feedback.first();
        }

        if (!$feedback.length) {
            $feedback = $(
                `<small class="feedback-validacion form-text d-block"${clave ? ` data-campo="${clave}"` : ''} style="display:none;"></small>`
            );
            $input.after($feedback);
        } else if (!$feedback.prev().is($input)) {
            $input.after($feedback);
        }

        $input.siblings('.feedback-validacion, .invalid-feedback, .valid-feedback').not($feedback).remove();
        $input.nextAll('.feedback-validacion, .invalid-feedback, .valid-feedback').not($feedback).remove();

        return $feedback;
    }

    function establecerEstadoCampo($input, estado, mensaje = '') {
        if (!$input || !$input.length) return false;
        const $el = $input.first();
        const $feedback = obtenerFeedbackUnico($el);

        if (estado === 'valido') {
            marcarCampo($el, true, { feedback: false });
            $feedback
                .removeClass('invalid-feedback text-danger')
                .addClass('valid-feedback text-success d-block')
                .text(mensaje || 'Nombre disponible')
                .css('color', '#198754')
                .show();
            return true;
        }

        if (estado === 'verificando') {
            $el.removeClass('is-valid is-invalid').css({ 'border-color': '', 'box-shadow': '' });
            $feedback
                .removeClass('invalid-feedback valid-feedback text-danger text-success')
                .addClass('form-text d-block')
                .text(mensaje || 'Verificando disponibilidad...')
                .css('color', '#6c757d')
                .show();
            return true;
        }

        if (estado === 'invalido') {
            marcarCampo($el, false, { feedback: false });
            $feedback
                .removeClass('valid-feedback text-success')
                .addClass('invalid-feedback text-danger d-block')
                .text(mensaje || MENSAJE_NOMBRE)
                .css('color', '#dc3545')
                .show();
            return false;
        }

        $el.removeClass('is-valid is-invalid').css({ 'border-color': '', 'box-shadow': '' });
        $feedback
            .removeClass('invalid-feedback valid-feedback text-danger text-success d-block')
            .text('')
            .hide();
        return false;
    }

    function limpiarEstadoCampo($input) {
        if (!$input || !$input.length) return;
        $input.each(function () {
            const $el = $(this);
            const clave = obtenerClaveCampo($el);
            $el.removeClass('is-invalid is-valid').css({ 'border-color': '', 'box-shadow': '' });

            if (clave) {
                if (timersDebounce.has(clave)) {
                    clearTimeout(timersDebounce.get(clave));
                    timersDebounce.delete(clave);
                }
                estadoDuplicados.delete(clave);
                $(`.feedback-validacion[data-campo="${clave}"]`).remove();
            }
            $el.siblings('.feedback-validacion, .invalid-feedback, .valid-feedback').remove();
            $el.nextAll('.feedback-validacion, .invalid-feedback, .valid-feedback').remove();
        });
    }

    function limpiarModal(modalSelector, formSelector = null) {
        bloqueandoValidacion = true;
        tokenVerificacion++;
        if (formSelector && $(formSelector).length) {
            $(formSelector)[0].reset();
        }
        const $modal = $(modalSelector);
        $modal.find('input, select, textarea').each(function () {
            limpiarEstadoCampo($(this));
        });
        bloqueandoValidacion = false;
    }

    function esFormatoNombreValido(valor) {
        if (!valor || valor.length < 3 || valor.length > 50) {
            return false;
        }
        return typeof validar === 'function'
            ? validar('nombreTipoPedido', valor)
            : /^[a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\s]{3,50}$/.test(valor);
    }

    function obtenerIdExcluirPorInput($input) {
        if ($input.is('#edit_activo_nombre')) {
            const id = parseInt($('#edit_activo_id').val() || '0', 10);
            return Number.isFinite(id) && id > 0 ? id : 0;
        }
        if ($input.is('#edit_nombre_pedido')) {
            const id = parseInt($('#edit_id_pedido').val() || '0', 10);
            return Number.isFinite(id) && id > 0 ? id : 0;
        }
        return 0;
    }

    function consultarDuplicadoAjax(nombre, idExcluir = 0) {
        const params = { ajax: 'verificar_duplicado', nombre };
        if (idExcluir > 0) {
            params.id_accion = idExcluir;
        }

        return $.ajax({
            url: urlModulo,
            type: 'GET',
            data: params,
            dataType: 'json'
        });
    }

    function programarVerificacionDuplicado($input) {
        const $el = $input.first();
        const clave = obtenerClaveCampo($el);
        if (!clave) return;

        if (timersDebounce.has(clave)) {
            clearTimeout(timersDebounce.get(clave));
        }

        const valor = String($el.val() ?? '').trim();
        if (!esFormatoNombreValido(valor)) {
            estadoDuplicados.set(clave, { valor, duplicado: false, verificado: true });
            return;
        }

        const idExcluir = obtenerIdExcluirPorInput($el);
        const miToken = ++tokenVerificacion;

        estadoDuplicados.set(clave, { valor, duplicado: false, verificado: false });
        establecerEstadoCampo($el, 'verificando', 'Verificando disponibilidad...');

        const timerId = setTimeout(async function () {
            if (bloqueandoValidacion) return;

            const valorActual = String($el.val() ?? '').trim();
            if (valorActual !== valor) return;

            try {
                const resp = await consultarDuplicadoAjax(valorActual, idExcluir);
                if (bloqueandoValidacion || miToken !== tokenVerificacion) return;

                const valorEnMomento = String($el.val() ?? '').trim();
                if (valorEnMomento !== valorActual) return;

                if (!valorEnMomento) {
                    establecerEstadoCampo($el, 'invalido', 'El nombre del tipo de pedido es obligatorio.');
                    return;
                }

                if (!esFormatoNombreValido(valorEnMomento)) {
                    establecerEstadoCampo($el, 'invalido', MENSAJE_NOMBRE);
                    return;
                }

                const esDuplicado = Boolean(resp && resp.success && resp.duplicado);
                estadoDuplicados.set(clave, {
                    valor: valorActual,
                    duplicado: esDuplicado,
                    verificado: true
                });

                if (esDuplicado) {
                    establecerEstadoCampo($el, 'invalido', resp.message || MENSAJE_DUPLICADO);
                } else {
                    establecerEstadoCampo($el, 'valido', 'Nombre disponible');
                }
            } catch (err) {
                if (miToken === tokenVerificacion && String($el.val() ?? '').trim() === valor) {
                    estadoDuplicados.set(clave, { valor, duplicado: false, verificado: true });
                    establecerEstadoCampo($el, 'valido', 'Nombre válido');
                }
            }
        }, 350);

        timersDebounce.set(clave, timerId);
    }

    function validarNombrePedido(elemento, verificarServidor = true) {
        const $input = $(elemento).first();
        if (!$input.length) return false;

        const clave = obtenerClaveCampo($input);
        const elDom = $input.get(0);
        const textoActual = elDom && typeof elDom.value === 'string'
            ? elDom.value
            : String($input.val() ?? '');
        const valor = textoActual.trim();

        if (valor === '') {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            if (clave) estadoDuplicados.delete(clave);
            return establecerEstadoCampo($input, 'invalido', 'El nombre del tipo de pedido es obligatorio.');
        }

        if (!esFormatoNombreValido(valor)) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            return establecerEstadoCampo($input, 'invalido', MENSAJE_NOMBRE);
        }

        const cached = clave ? estadoDuplicados.get(clave) : null;
        if (cached && cached.valor === valor && cached.verificado) {
            if (cached.duplicado) {
                return establecerEstadoCampo($input, 'invalido', MENSAJE_DUPLICADO);
            }
            return establecerEstadoCampo($input, 'valido', 'Nombre disponible');
        }

        establecerEstadoCampo($input, 'valido', 'Nombre válido');
        if (verificarServidor) {
            programarVerificacionDuplicado($input);
        }
        return true;
    }

    async function validarNombreAntesDeEnviar(elemento) {
        const $input = $(elemento).first();
        if (!validarNombrePedido($input, false)) {
            return false;
        }

        const clave = obtenerClaveCampo($input);
        const valor = String($input.val() ?? '').trim();
        const idExcluir = obtenerIdExcluirPorInput($input);

        if (clave && timersDebounce.has(clave)) {
            clearTimeout(timersDebounce.get(clave));
            timersDebounce.delete(clave);
        }

        const miToken = ++tokenVerificacion;
        establecerEstadoCampo($input, 'verificando', 'Verificando duplicados...');

        try {
            const resp = await consultarDuplicadoAjax(valor, idExcluir);
            if (miToken !== tokenVerificacion) return false;

            const esDuplicado = Boolean(resp && resp.success && resp.duplicado);
            if (clave) {
                estadoDuplicados.set(clave, { valor, duplicado: esDuplicado, verificado: true });
            }

            if (esDuplicado) {
                return establecerEstadoCampo($input, 'invalido', resp.message || MENSAJE_DUPLICADO);
            }

            return establecerEstadoCampo($input, 'valido', 'Nombre disponible');
        } catch (err) {
            return establecerEstadoCampo($input, 'valido', 'Nombre válido');
        }
    }

    function vincularTiempoReal(selector) {
        $(document).on('input change blur', selector, function () {
            if (bloqueandoValidacion) return;
            validarNombrePedido(this, true);
        });
    }

    vincularTiempoReal('#nombre_tipo_pedido');
    vincularTiempoReal('#edit_activo_nombre');
    vincularTiempoReal('#edit_nombre_pedido');

    function inicializarDataTable() {
        if ($.fn.DataTable.isDataTable('#tablaTipoPedido')) {
            tablaDataTable.destroy();
        }

        const estadoFiltro = verEliminados ? 'Inactivo' : 'Activo';

        tablaDataTable = $('#tablaTipoPedido').DataTable({
            ajax: {
                url: `${urlModulo}&ajax=listar`,
                type: 'GET',
                dataType: 'json',
                dataSrc: function (json) {
                    let pedidos = [];
                    if (json && Array.isArray(json.pedidos)) {
                        pedidos = json.pedidos;
                    }
                    return pedidos.filter(p => p.status_tipo_servicio === estadoFiltro);
                },
                error: async function () {
                    await errorAlert('Error de conexión', 'No se pudieron cargar los tipos de pedido.');
                }
            },
            columns: [
                {
                    data: 'nombre_tipo_pedido',
                    type: 'string',
                    render: function (data) {
                        return `<span class="fw-bold">${escaparHTML(data)}</span>`;
                    }
                },
                {
                    data: 'status_tipo_servicio',
                    type: 'string',
                    render: function (data) {
                        return data === 'Activo'
                            ? '<span class="badge bg-success">Activo</span>'
                            : '<span class="badge bg-danger">Inactivo</span>';
                    }
                },
                {
                    data: null,
                    orderable: false,
                    searchable: false,
                    className: 'text-center',
                    render: function (data) {
                        const id = escaparHTML(data.id_tipo_pedido);
                        const nombre = escaparHTML(data.nombre_tipo_pedido);
                        const estado = escaparHTML(data.status_tipo_servicio);

                        let acciones = '';
                        if (estado === 'Activo') {
                            acciones = `
                                <button type="button" class="btn btn-sm btn-outline-primary btnEditarActivo me-1" data-id="${id}" data-nombre="${nombre}" data-estado="${estado}" title="Editar Tipo de Pedido">
                                    <i class="bi bi-pencil-square"></i>
                                </button>
                                <button type="button" class="btn btn-sm btn-outline-danger btnCambiarEstado" data-id="${id}" data-nombre="${nombre}" data-estado="Inactivo" title="Inhabilitar Tipo de Pedido">
                                    <i class="bi bi-trash3-fill"></i>
                                </button>
                            `;
                        } else {
                            acciones = `
                                <button type="button" class="btn btn-sm btn-outline-warning btnEditarInactivo" data-id="${id}" data-nombre="${nombre}" data-estado="${estado}" title="Editar / Reactivar">
                                    <i class="bi bi-pencil-square"></i>
                                </button>
                            `;
                        }
                        return `<div>${acciones}</div>`;
                    }
                }
            ],
            processing: true,
            language: {
                ...lenguajeDataTableEs,
                processing: crearMarkupSkeletonDataTable($('#tablaTipoPedido thead th').length)
            },
            pageLength: 10,
            responsive: true,
            ordering: true,
            order: [[0, 'asc']],
            dom: '<"row mb-3"<"col-md-6"l><"col-md-6 text-end"f>>rt<"row mt-3"<"col-md-6"i><"col-md-6"p>>'
        });
    }

    function recargarTablaPedidos() {
        if (tablaDataTable) {
            tablaDataTable.ajax.reload(null, false);
        } else {
            inicializarDataTable();
        }
    }

    async function procesarGuardado({ datosBody, modalSelector, formSelector, $inputObjetivo }) {
        if (guardandoSolicitud) return;
        guardandoSolicitud = true;
        bloqueandoValidacion = true;
        try {
            const respuesta = await $.ajax({
                url: urlModulo,
                type: 'POST',
                data: datosBody,
                dataType: 'json'
            });

            if (respuesta.success) {
                limpiarModal(modalSelector, formSelector);

                const modalElement = $(modalSelector)[0];
                if (modalElement) {
                    const modalInstance = bootstrap.Modal.getInstance(modalElement);
                    if (modalInstance) modalInstance.hide();
                }

                recargarTablaPedidos();
                await successAlert('¡Completado!', respuesta.message);
            } else {
                if ($inputObjetivo && $inputObjetivo.length) {
                    const clave = obtenerClaveCampo($inputObjetivo);
                    const valor = String($inputObjetivo.val() ?? '').trim();
                    if (clave && String(respuesta.message || '').toLowerCase().includes('registrado')) {
                        estadoDuplicados.set(clave, { valor, duplicado: true, verificado: true });
                    }
                    establecerEstadoCampo($inputObjetivo, 'invalido', respuesta.message || MENSAJE_NOMBRE);
                }
                await errorAlert('Error de validación', respuesta.message);
            }
        } catch (error) {
            await errorAlert('Error', 'Ocurrió un error inesperado al procesar la solicitud.');
        } finally {
            bloqueandoValidacion = false;
            guardandoSolicitud = false;
        }
    }

    async function ejecutarRegistro() {
        const inputNombre = $('#nombre_tipo_pedido');
        if (!(await validarNombreAntesDeEnviar(inputNombre))) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }

        await procesarGuardado({
            datosBody: { nombre: String(inputNombre.val() ?? '').trim() },
            modalSelector: '#modalRegistrarPedido',
            formSelector: '#formTipoPedido',
            $inputObjetivo: inputNombre
        });
    }

    async function ejecutarEdicionActivo() {
        const id = $('#edit_activo_id').val();
        const inputNombre = $('#edit_activo_nombre');
        if (!(await validarNombreAntesDeEnviar(inputNombre))) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }

        await procesarGuardado({
            datosBody: {
                id_accion: id,
                nuevo_estado: 'Activo',
                nombre: String(inputNombre.val() ?? '').trim()
            },
            modalSelector: '#modalEditarActivo',
            formSelector: '#formEditarActivo',
            $inputObjetivo: inputNombre
        });
    }

    async function ejecutarEdicionInactivo() {
        const id = $('#edit_id_pedido').val();
        const inputNombre = $('#edit_nombre_pedido');
        const nuevoEstado = $('#edit_status_pedido').val();
        if (!(await validarNombreAntesDeEnviar(inputNombre))) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }

        await procesarGuardado({
            datosBody: {
                id_accion: id,
                nombre: String(inputNombre.val() ?? '').trim(),
                nuevo_estado: nuevoEstado
            },
            modalSelector: '#modalEditarInactivo',
            formSelector: '#formEditarPedido',
            $inputObjetivo: inputNombre
        });
    }

    // Evitar que Enter envíe el formulario por defecto o active otro botón del modal
    $(document).on('keydown', '#modalRegistrarPedido input, #modalEditarActivo input, #modalEditarInactivo input', async function (e) {
        if (e.key === 'Enter' || e.which === 13) {
            e.preventDefault();
            e.stopPropagation();

            if ($(this).is('#nombre_tipo_pedido')) {
                await ejecutarRegistro();
            } else if ($(this).is('#edit_activo_nombre')) {
                await ejecutarEdicionActivo();
            } else if ($(this).is('#edit_nombre_pedido')) {
                await ejecutarEdicionInactivo();
            }
        }
    });

    // Interceptar submit de formularios para que nunca recarguen ni salgan de la vista
    $(document).on('submit', '#formTipoPedido', async function (evento) {
        evento.preventDefault();
        await ejecutarRegistro();
    });

    $(document).on('submit', '#formEditarActivo', async function (evento) {
        evento.preventDefault();
        await ejecutarEdicionActivo();
    });

    $(document).on('submit', '#formEditarPedido', async function (evento) {
        evento.preventDefault();
        await ejecutarEdicionInactivo();
    });

    // Evento Registrar (AJAX POST)
    $('#btnEnvio').on('click', async function (evento) {
        evento.preventDefault();
        await ejecutarRegistro();
    });

    // Evento Editar Activo (AJAX POST)
    $('#btnGuardarEdicionActivo').on('click', async function (evento) {
        evento.preventDefault();
        await ejecutarEdicionActivo();
    });

    // Evento Editar Inactivo / Reactivar (AJAX POST)
    $('#btnGuardarEdicionInactivo').on('click', async function (evento) {
        evento.preventDefault();
        await ejecutarEdicionInactivo();
    });

    $(document).on('click', '.btnCambiarEstado', async function () {
        const id = $(this).data('id');
        const nuevoEstado = $(this).data('estado');

        confirmDeleteAlert(async () => {
            try {
                const respuesta = await $.ajax({
                    url: urlModulo,
                    type: 'POST',
                    data: { id_accion: id, nuevo_estado: nuevoEstado },
                    dataType: 'json'
                });

                if (respuesta.success) {
                    await successAlert('Inhabilitado', respuesta.message);
                    recargarTablaPedidos();
                } else {
                    await errorAlert('Error', respuesta.message);
                }
            } catch (error) {
                await errorAlert('Error', 'No se pudo cambiar el estado del tipo de pedido.');
            }
        });
    });

    $(document).on('keydown', '#nombre_tipo_pedido, #edit_activo_nombre, #edit_nombre_pedido', soloLetrasTeclado);

    $('#btnAlternarEstado').on('click', function () {
        verEliminados = !verEliminados;
        const $btn = $(this);

        if (verEliminados) {
            $btn.attr('data-vista', 'eliminados').removeClass('btn-outline-secondary').addClass('btn-secondary');
            $('#txtBotonEstado').text('Ver Activos');
            $('#iconoEstado').removeClass('bi-eye-slash-fill').addClass('bi-eye-fill');
            $('#tituloVista').text('Tipos de Pedido Inhabilitados');
        } else {
            $btn.attr('data-vista', 'activos').removeClass('btn-secondary').addClass('btn-outline-secondary');
            $('#txtBotonEstado').text('Ver inhabilitados');
            $('#iconoEstado').removeClass('bi-eye-fill').addClass('bi-eye-slash-fill');
            $('#tituloVista').text('Tipo de Pedido');
        }
        inicializarDataTable();
    });

    $(document).on('click', '.btnEditarActivo', function () {
        limpiarModal('#modalEditarActivo', '#formEditarActivo');
        $('#edit_activo_id').val($(this).data('id'));
        $('#edit_activo_nombre').val($(this).data('nombre'));
        bootstrap.Modal.getOrCreateInstance($('#modalEditarActivo')[0]).show();
    });

    $(document).on('click', '.btnEditarInactivo', function () {
        limpiarModal('#modalEditarInactivo', '#formEditarPedido');
        $('#edit_id_pedido').val($(this).data('id'));
        $('#edit_nombre_pedido').val($(this).data('nombre'));
        $('#edit_status_pedido').val($(this).data('estado') || 'Inactivo');
        bootstrap.Modal.getOrCreateInstance($('#modalEditarInactivo')[0]).show();
    });

    // Carga inicial de la tabla
    inicializarDataTable();
});
