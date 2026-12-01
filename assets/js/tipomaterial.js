import $ from 'jquery';
import { lenguajeDataTableEs } from './helpers/datatable-espanol.js';
import { crearMarkupSkeletonDataTable } from './helpers/datatable-skeleton.js';
import { successAlert, errorAlert, confirmDeleteAlert } from './helpers/alerts.js';
import { obtenerPatron, validar, marcarCampo } from './helpers/expresiones.js';

$(document).ready(function () {
    let tablaDataTable = null;
    let verEliminados = false;
    let bloqueandoValidacion = false;
    let guardandoSolicitud = false;
    let tokenVerificacion = 0;

    const MENSAJE_NOMBRE = 'El nombre solo debe contener letras, números y caracteres (entre 3 y 50 caracteres).';
    const MENSAJE_DUPLICADO = 'El tipo de material ya se encuentra registrado en el sistema.';
    const MENSAJE_DESCRIPCION = 'La descripción contiene caracteres no válidos (máximo 250 caracteres).';

    const estadoDuplicados = new Map();
    const timersDebounce = new Map();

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
        return true;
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

    function bloqEntradaNoPermitida($input, clavePatron) {
        $input.on('keypress', function (e) {
            if (bloqueandoValidacion || e.ctrlKey || e.altKey || e.metaKey || e.which < 32) return;

            const char = String.fromCharCode(e.which);
            const valActual = String($(this).val() || '');
            const selStart = this.selectionStart ?? valActual.length;
            const selEnd = this.selectionEnd ?? valActual.length;
            const nuevoVal = valActual.slice(0, selStart) + char + valActual.slice(selEnd);

            try {
                const patron = obtenerPatron(clavePatron);
                const fuente = patron.source.replace(/^\^|\$$/g, '');
                const baseSinRango = fuente.includes('{')
                    ? fuente.replace(/\{[^}]+\}/, '+')
                    : fuente;
                const regexParcial = new RegExp('^' + baseSinRango + '$');

                if (!regexParcial.test(nuevoVal)) {
                    e.preventDefault();
                }
            } catch (err) {}
        });

        $input.on('paste', function (e) {
            if (bloqueandoValidacion) return;
            const pastedText = (e.originalEvent || e).clipboardData?.getData('text') || '';
            const valActual = String($(this).val() || '');
            const selStart = this.selectionStart ?? valActual.length;
            const selEnd = this.selectionEnd ?? valActual.length;
            const nuevoVal = valActual.slice(0, selStart) + pastedText + valActual.slice(selEnd);

            try {
                if (!validar(clavePatron, nuevoVal)) {
                    e.preventDefault();
                }
            } catch (err) {}
        });
    }

    function esFormatoNombreValido(valor) {
        if (!valor || valor.length < 3 || valor.length > 50) {
            return false;
        }
        return validar('nombreTipoMaterial', valor);
    }

    function obtenerIdExcluirPorInput($input) {
        if ($input.is('#edit_activo_nombre')) {
            const id = parseInt($('#edit_activo_id').val() || '0', 10);
            return Number.isFinite(id) && id > 0 ? id : 0;
        }
        if ($input.is('#edit_nombre_material')) {
            const id = parseInt($('#edit_id_material').val() || '0', 10);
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
            url: 'index.php?controller=tipoMateriaPrima&action=listar',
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

        const valor = String($el.val() || '').trim();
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

            const valorActual = String($el.val() || '').trim();
            if (valorActual !== valor) return;

            try {
                const resp = await consultarDuplicadoAjax(valorActual, idExcluir);
                if (bloqueandoValidacion || miToken !== tokenVerificacion) return;

                const valorEnMomento = String($el.val() || '').trim();
                if (valorEnMomento !== valorActual) return;

                if (!valorEnMomento) {
                    establecerEstadoCampo($el, 'invalido', 'El nombre del material es obligatorio.');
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
                if (miToken === tokenVerificacion && String($el.val() || '').trim() === valor) {
                    estadoDuplicados.set(clave, { valor, duplicado: false, verificado: true });
                    establecerEstadoCampo($el, 'valido', 'Nombre válido');
                }
            }
        }, 350);

        timersDebounce.set(clave, timerId);
    }

    function validarNombreTipo($input, verificarServidor = true) {
        if (!$input || !$input.length) return false;
        const $el = $input.first();
        const clave = obtenerClaveCampo($el);
        const valor = String($el.val() || '').trim();

        if (!valor) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            if (clave) estadoDuplicados.delete(clave);
            return establecerEstadoCampo($el, 'invalido', 'El nombre del material es obligatorio.');
        }

        if (valor.length < 3) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            return establecerEstadoCampo($el, 'invalido', `Faltan caracteres: mínimo 3 (actual: ${valor.length}).`);
        }

        if (valor.length > 50) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            return establecerEstadoCampo($el, 'invalido', 'Máximo 50 caracteres permitidos.');
        }

        if (!validar('nombreTipoMaterial', valor)) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
                timersDebounce.delete(clave);
            }
            return establecerEstadoCampo($el, 'invalido', MENSAJE_NOMBRE);
        }

        const cached = clave ? estadoDuplicados.get(clave) : null;
        if (cached && cached.valor === valor && cached.verificado) {
            if (cached.duplicado) {
                return establecerEstadoCampo($el, 'invalido', MENSAJE_DUPLICADO);
            }
            return establecerEstadoCampo($el, 'valido', 'Nombre disponible');
        }

        establecerEstadoCampo($el, 'valido', 'Nombre válido');
        if (verificarServidor) {
            programarVerificacionDuplicado($el);
        }
        return true;
    }

    async function validarNombreAntesDeEnviar($input) {
        if (!validarNombreTipo($input, false)) {
            return false;
        }

        const $el = $input.first();
        const clave = obtenerClaveCampo($el);
        const valor = String($el.val() || '').trim();
        const idExcluir = obtenerIdExcluirPorInput($el);

        if (clave && timersDebounce.has(clave)) {
            clearTimeout(timersDebounce.get(clave));
            timersDebounce.delete(clave);
        }

        const miToken = ++tokenVerificacion;
        establecerEstadoCampo($el, 'verificando', 'Verificando duplicados...');

        try {
            const resp = await consultarDuplicadoAjax(valor, idExcluir);
            if (miToken !== tokenVerificacion) return false;

            const esDuplicado = Boolean(resp && resp.success && resp.duplicado);
            if (clave) {
                estadoDuplicados.set(clave, { valor, duplicado: esDuplicado, verificado: true });
            }

            if (esDuplicado) {
                return establecerEstadoCampo($el, 'invalido', resp.message || MENSAJE_DUPLICADO);
            }

            return establecerEstadoCampo($el, 'valido', 'Nombre disponible');
        } catch (err) {
            return establecerEstadoCampo($el, 'valido', 'Nombre válido');
        }
    }

    function validarDescripcionTipo($input) {
        if (!$input || !$input.length) return false;
        const $el = $input.first();
        const valor = String($el.val() || '').trim();

        if (!valor) {
            limpiarEstadoCampo($el);
            return true;
        }

        if (valor.length > 250) {
            return establecerEstadoCampo($el, 'invalido', 'La descripción no puede superar los 250 caracteres.');
        }

        const esValido = validar('descripcionTipoMaterial', valor);
        if (!esValido) {
            return establecerEstadoCampo($el, 'invalido', MENSAJE_DESCRIPCION);
        }

        return establecerEstadoCampo($el, 'valido', 'Descripción válida');
    }

    function validarCampoEntrada($input, clavePatron, esRequerido = true, verificarServidor = true) {
        if (!$input || !$input.length) return false;
        if (clavePatron === 'descripcionTipoMaterial' || !esRequerido) {
            return validarDescripcionTipo($input);
        }
        return validarNombreTipo($input, verificarServidor);
    }

    function configurarCampo(selector, clavePatron, esRequerido = true) {
        const $el = $(selector);
        bloqEntradaNoPermitida($el, clavePatron);
        $(document).on('input change blur', selector, function () {
            if (bloqueandoValidacion) return;
            validarCampoEntrada($(this), clavePatron, esRequerido, true);
        });
    }

    configurarCampo('#nombre_tipo_material', 'nombreTipoMaterial', true);
    configurarCampo('#descripcion_tipo_material', 'descripcionTipoMaterial', false);

    configurarCampo('#edit_activo_nombre', 'nombreTipoMaterial', true);
    configurarCampo('#edit_activo_descripcion', 'descripcionTipoMaterial', false);

    configurarCampo('#edit_nombre_material', 'nombreTipoMaterial', true);
    configurarCampo('#edit_descripcion_material', 'descripcionTipoMaterial', false);

    function limpiarFormulario(formSelector, $inputsJQuery = null) {
        bloqueandoValidacion = true;
        tokenVerificacion++;
        if (formSelector && $(formSelector).length > 0) {
            const $form = $(formSelector);
            $form.trigger('reset');
            $form.find('input, select, textarea').each(function () {
                limpiarEstadoCampo($(this));
            });
        } else if ($inputsJQuery && $inputsJQuery.length > 0) {
            limpiarEstadoCampo($inputsJQuery);
        }
        bloqueandoValidacion = false;
    }

    function inicializarDataTable() {
        const $tabla = $('#tablaTipoMaterial');
        if ($.fn.DataTable.isDataTable($tabla)) {
            $tabla.DataTable().destroy();
        }

        const estadoFiltro = verEliminados ? 'Inactivo' : 'Activo';

        tablaDataTable = $tabla.DataTable({
            ajax: {
                url: 'index.php?controller=tipoMateriaPrima&action=listar&ajax=listar',
                method: 'GET',
                data: { Consultar: 'yes', estado: estadoFiltro },
                dataSrc: function (json) {
                    const lista = (json && Array.isArray(json.materiales)) ? json.materiales : [];
                    return lista.filter(mat => {
                        const estadoReal = mat.status_tipo_materia || mat.status_tipo_material;
                        return estadoReal === estadoFiltro;
                    });
                }
            },
            columns: [
                {
                    data: 'nombre_de_material',
                    type: 'string',
                    render: function (data, type, row) {
                        const nombre = data || row.nombre || '';
                        return `<span class="fw-bold">${nombre}</span>`;
                    }
                },
                {
                    data: 'descripcion',
                    type: 'string',
                    render: function (data) {
                        return data && String(data).trim() !== '' ? data : 'Sin especificaciones';
                    }
                },
                {
                    data: null,
                    type: 'string',
                    render: function (data) {
                        const estadoReal = data.status_tipo_materia || data.status_tipo_material;
                        return estadoReal === 'Activo'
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
                        const id = data.id_tipo_materia_prima;
                        const nombreMat = data.nombre_de_material || data.nombre;
                        const descMat = data.descripcion || 'Sin especificaciones';
                        const estadoReal = data.status_tipo_materia || data.status_tipo_material;

                        if (estadoReal === 'Activo') {
                            return `
                                <button type="button" class="btn btn-sm btn-outline-primary btnEditarActivo me-1"
                                        data-id="${id}"
                                        data-nombre="${nombreMat}"
                                        data-descripcion="${descMat}"
                                        data-estado="${estadoReal}">
                                    <i class="bi bi-pencil-square"></i>
                                </button>
                                <button type="button" class="btn btn-sm btn-outline-danger btnCambiarEstado"
                                        data-id="${id}"
                                        data-nombre="${nombreMat}"
                                        data-estado="Inactivo">
                                    <i class="bi bi-trash3-fill"></i>
                                </button>`;
                        } else {
                            return `
                                <button type="button" class="btn btn-sm btn-outline-warning btnEditarInactivo"
                                        data-id="${id}"
                                        data-nombre="${nombreMat}"
                                        data-descripcion="${descMat}"
                                        data-estado="${estadoReal}">
                                    <i class="bi bi-pencil-square"></i>
                                </button>`;
                        }
                    }
                }
            ],
            processing: true,
            responsive: true,
            pageLength: 10,
            language: {
                ...lenguajeDataTableEs,
                processing: crearMarkupSkeletonDataTable($tabla.find('thead th').length)
            },
            ordering: true,
            order: [[0, 'asc']],
            dom: '<"row mb-3"<"col-md-6"l><"col-md-6 text-end"f>>rt<"row mt-3"<"col-md-6"i><"col-md-6"p>>'
        });
    }

    async function enviarPeticion(dataPayload) {
        return await $.ajax({
            url: 'index.php?controller=tipoMateriaPrima&action=listar',
            type: 'POST',
            data: dataPayload,
            dataType: 'json'
        });
    }

    $('#btnAlternarEstado').on('click', function () {
        verEliminados = !verEliminados;
        const $btn = $(this);

        if (verEliminados) {
            $btn.attr('data-vista', 'eliminados').removeClass('btn-outline-secondary').addClass('btn-secondary');
            $('#txtBotonEstado').text('Ver Activos');
            $('#iconoEstado').removeClass('bi-eye-slash-fill').addClass('bi-eye-fill');
            $('#tituloVista').text('Tipos de Material Inhabilitados');
        } else {
            $btn.attr('data-vista', 'activos').removeClass('btn-secondary').addClass('btn-outline-secondary');
            $('#txtBotonEstado').text('Ver inhabilitados');
            $('#iconoEstado').removeClass('bi-eye-fill').addClass('bi-eye-slash-fill');
            $('#tituloVista').text('Tipo de Material');
        }
        inicializarDataTable();
    });

    $('#modalRegistrarMaterial').on('hide.bs.modal', () => $(document.activeElement).trigger('blur'));
    $('#modalRegistrarMaterial').find('[data-bs-dismiss="modal"]:not(.btn-close)').on('click', () => {
        limpiarFormulario('#formTipoMaterial');
    });

    $('#modalEditarActivo').on('hide.bs.modal', () => $(document.activeElement).trigger('blur'));
    $('#modalEditarActivo').find('[data-bs-dismiss="modal"]:not(.btn-close)').on('click', () => {
        limpiarFormulario(null, $('#edit_activo_nombre, #edit_activo_descripcion'));
        $('#edit_activo_id').val('');
    });

    $('#modalEditarInactivo').on('hide.bs.modal', () => $(document.activeElement).trigger('blur'));
    $('#modalEditarInactivo').find('[data-bs-dismiss="modal"]:not(.btn-close)').on('click', () => {
        limpiarFormulario('#formEditarMaterial');
        $('#edit_id_material').val('');
    });

    async function ejecutarRegistro() {
        if (guardandoSolicitud) return;

        const $inputNombre = $('#nombre_tipo_material');
        const $inputDesc = $('#descripcion_tipo_material');

        const esNombreValido = await validarNombreAntesDeEnviar($inputNombre);
        const esDescValida = validarCampoEntrada($inputDesc, 'descripcionTipoMaterial', false, false);

        if (!esNombreValido || !esDescValida) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }

        guardandoSolicitud = true;
        bloqueandoValidacion = true;

        try {
            const response = await enviarPeticion({
                nombre: String($inputNombre.val() || '').trim(),
                descripcion: String($inputDesc.val() || '').trim()
            });

            if (response.success) {
                $(document.activeElement).trigger('blur');
                limpiarFormulario('#formTipoMaterial');
                const modalEl = $('#modalRegistrarMaterial').get(0);
                if (modalEl) {
                    bootstrap.Modal.getInstance(modalEl)?.hide();
                }
                inicializarDataTable();
                await successAlert('Completado', response.message);
            } else {
                const msg = String(response.message || '');
                if (msg.toLowerCase().includes('nombre') || msg.toLowerCase().includes('registrado') || msg.toLowerCase().includes('material')) {
                    const clave = obtenerClaveCampo($inputNombre);
                    const valor = String($inputNombre.val() || '').trim();
                    if (clave && msg.toLowerCase().includes('registrado')) {
                        estadoDuplicados.set(clave, { valor, duplicado: true, verificado: true });
                    }
                    establecerEstadoCampo($inputNombre, 'invalido', msg);
                } else if (msg.toLowerCase().includes('descripción') || msg.toLowerCase().includes('descripcion')) {
                    establecerEstadoCampo($inputDesc, 'invalido', msg);
                }
                await errorAlert('Error de Validación', msg);
            }
        } catch (error) {
            await errorAlert('Error', 'Error inesperado de comunicación con el servidor.');
        } finally {
            bloqueandoValidacion = false;
            guardandoSolicitud = false;
        }
    }

    async function ejecutarEdicionActivo() {
        if (guardandoSolicitud) return;

        const id = $('#edit_activo_id').val();
        const $inputNombre = $('#edit_activo_nombre');
        const $inputDesc = $('#edit_activo_descripcion');

        const esNombreValido = await validarNombreAntesDeEnviar($inputNombre);
        const esDescValida = validarCampoEntrada($inputDesc, 'descripcionTipoMaterial', false, false);

        if (!esNombreValido || !esDescValida) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }

        guardandoSolicitud = true;
        bloqueandoValidacion = true;

        try {
            const response = await enviarPeticion({
                id_accion: id,
                nombre: String($inputNombre.val() || '').trim(),
                descripcion: String($inputDesc.val() || '').trim()
            });

            if (response.success) {
                $(document.activeElement).trigger('blur');
                limpiarFormulario(null, $('#edit_activo_nombre, #edit_activo_descripcion'));
                $('#edit_activo_id').val('');
                const modalEl = $('#modalEditarActivo').get(0);
                if (modalEl) {
                    bootstrap.Modal.getInstance(modalEl)?.hide();
                }
                inicializarDataTable();
                await successAlert('Actualizado', response.message);
            } else {
                const msg = String(response.message || '');
                if (msg.toLowerCase().includes('nombre') || msg.toLowerCase().includes('registrado') || msg.toLowerCase().includes('material')) {
                    const clave = obtenerClaveCampo($inputNombre);
                    const valor = String($inputNombre.val() || '').trim();
                    if (clave && msg.toLowerCase().includes('registrado')) {
                        estadoDuplicados.set(clave, { valor, duplicado: true, verificado: true });
                    }
                    establecerEstadoCampo($inputNombre, 'invalido', msg);
                } else if (msg.toLowerCase().includes('descripción') || msg.toLowerCase().includes('descripcion')) {
                    establecerEstadoCampo($inputDesc, 'invalido', msg);
                }
                await errorAlert('Error', msg);
            }
        } catch (error) {
            await errorAlert('Error', 'Error al procesar la actualización.');
        } finally {
            bloqueandoValidacion = false;
            guardandoSolicitud = false;
        }
    }

    async function ejecutarEdicionInactivo() {
        if (guardandoSolicitud) return;

        const id = $('#edit_id_material').val();
        const $inputNombre = $('#edit_nombre_material');
        const $inputDesc = $('#edit_descripcion_material');
        const nuevoEstado = $('#edit_status_material').val();

        const esNombreValido = await validarNombreAntesDeEnviar($inputNombre);
        const esDescValida = validarCampoEntrada($inputDesc, 'descripcionTipoMaterial', false, false);

        if (!esNombreValido || !esDescValida) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }

        guardandoSolicitud = true;
        bloqueandoValidacion = true;

        try {
            const response = await enviarPeticion({
                id_accion: id,
                nombre: String($inputNombre.val() || '').trim(),
                descripcion: String($inputDesc.val() || '').trim(),
                nuevo_estado: nuevoEstado
            });

            if (response.success) {
                $(document.activeElement).trigger('blur');
                limpiarFormulario('#formEditarMaterial');
                $('#edit_id_material').val('');
                const modalEl = $('#modalEditarInactivo').get(0);
                if (modalEl) {
                    bootstrap.Modal.getInstance(modalEl)?.hide();
                }
                inicializarDataTable();
                await successAlert('Actualizado', response.message || 'El registro ha sido actualizado correctamente.');
            } else {
                const msg = String(response.message || '');
                if (msg.toLowerCase().includes('nombre') || msg.toLowerCase().includes('registrado') || msg.toLowerCase().includes('material')) {
                    const clave = obtenerClaveCampo($inputNombre);
                    const valor = String($inputNombre.val() || '').trim();
                    if (clave && msg.toLowerCase().includes('registrado')) {
                        estadoDuplicados.set(clave, { valor, duplicado: true, verificado: true });
                    }
                    establecerEstadoCampo($inputNombre, 'invalido', msg);
                } else if (msg.toLowerCase().includes('descripción') || msg.toLowerCase().includes('descripcion')) {
                    establecerEstadoCampo($inputDesc, 'invalido', msg);
                }
                await errorAlert('Error', msg);
            }
        } catch (error) {
            await errorAlert('Error', 'Error al procesar la solicitud con el servidor.');
        } finally {
            bloqueandoValidacion = false;
            guardandoSolicitud = false;
        }
    }

    $(document).on('keydown', '#modalRegistrarMaterial input, #modalEditarActivo input, #modalEditarInactivo input', async function (e) {
        if (e.key === 'Enter' || e.which === 13) {
            e.preventDefault();
            e.stopPropagation();

            if ($(this).closest('#modalRegistrarMaterial').length) {
                await ejecutarRegistro();
            } else if ($(this).closest('#modalEditarActivo').length) {
                await ejecutarEdicionActivo();
            } else if ($(this).closest('#modalEditarInactivo').length) {
                await ejecutarEdicionInactivo();
            }
        }
    });

    $(document).on('submit', '#formTipoMaterial', async function (e) {
        e.preventDefault();
        await ejecutarRegistro();
    });

    $('#btnEnvio').on('click', async function (e) {
        e.preventDefault();
        await ejecutarRegistro();
    });

    $(document).on('click', '.btnEditarActivo', function () {
        const $btn = $(this);
        limpiarFormulario(null, $('#edit_activo_nombre, #edit_activo_descripcion'));

        $('#edit_activo_id').val($btn.data('id'));
        $('#edit_activo_nombre').val($btn.data('nombre'));
        $('#edit_activo_descripcion').val($btn.data('descripcion') === 'Sin especificaciones' ? '' : $btn.data('descripcion'));

        const modalEl = $('#modalEditarActivo').get(0);
        if (modalEl) {
            bootstrap.Modal.getOrCreateInstance(modalEl).show();
        }
    });

    $('#formEditarActivo').on('submit', async function (e) {
        e.preventDefault();
        await ejecutarEdicionActivo();
    });

    $(document).on('click', '.btnCambiarEstado', function () {
        const id = $(this).data('id');
        $(document.activeElement).trigger('blur');

        confirmDeleteAlert(async () => {
            try {
                const response = await enviarPeticion({
                    id_accion: id,
                    nuevo_estado: 'Inactivo'
                });

                if (response.success) {
                    await successAlert('Inhabilitado', response.message);
                    inicializarDataTable();
                } else {
                    await errorAlert('Error', response.message);
                }
            } catch (error) {
                await errorAlert('Error', 'No se pudo cambiar el estado del registro.');
            }
        });
    });

    $(document).on('click', '.btnEditarInactivo', function () {
        const $btn = $(this);
        limpiarFormulario('#formEditarMaterial');

        $('#edit_id_material').val($btn.data('id'));
        $('#edit_nombre_material').val($btn.data('nombre'));
        $('#edit_descripcion_material').val($btn.data('descripcion') === 'Sin especificaciones' ? '' : $btn.data('descripcion'));

        if ($('#edit_status_material').length > 0) {
            $('#edit_status_material').val($btn.data('estado') || 'Inactivo');
        }

        const modalEl = $('#modalEditarInactivo').get(0);
        if (modalEl) {
            bootstrap.Modal.getOrCreateInstance(modalEl).show();
        }
    });

    $('#formEditarMaterial').on('submit', async function (e) {
        e.preventDefault();
        await ejecutarEdicionInactivo();
    });

    inicializarDataTable();
});

