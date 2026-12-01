import $ from 'jquery';
import { lenguajeDataTableEs } from './helpers/datatable-espanol.js';
import { crearMarkupSkeletonDataTable } from './helpers/datatable-skeleton.js';
import { successAlert, errorAlert, confirmDeleteAlert } from './helpers/alerts.js';

// NO TOCAR LO QUE YA FUNCIONA, PORQUE LUEGO LO DAÑAN

$(document).ready(function () {
    const $txtNombre = $("#nombre_servicio");
    const $editNombre = $("#edit_nombre_servicio");
    const urlModulo = 'index.php?controller=servicio';

    let datatableInstancia = null;
    let verEliminados = false;
    let bloqueandoValidacion = false;
    let tokenVerificacion = 0;

    const regexCaracteresPermitidos = /^[a-zA-Z0-9ñÑáéíóúÁÉÍÓÚ\s]+$/;
    const regexNombreCompleto = /^[a-zA-Z0-9ñÑáéíóúÁÉÍÓÚ\s]{3,50}$/;
    const MENSAJE_ERROR_NOMBRE = 'El nombre del servicio debe tener entre 3 y 50 caracteres, conteniendo solo letras y números.';
    const MENSAJE_DUPLICADO = 'Ya existe un servicio registrado con ese nombre.';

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

    function establecerFeedback($input, estado, mensaje = '') {
        if (!$input || !$input.length) return;
        const $el = $input.first();
        const $feedback = obtenerFeedbackUnico($el);

        $el.removeClass('is-valid is-invalid');
        $feedback.removeClass('text-success text-danger');

        if (estado === 'valido') {
            $el.addClass('is-valid');
            $feedback
                .text(mensaje || 'Nombre válido')
                .addClass('text-success')
                .css('color', '#198754')
                .show();
        } else if (estado === 'verificando') {
            $feedback
                .text(mensaje || 'Verificando disponibilidad...')
                .css('color', '#6c757d')
                .show();
        } else if (estado === 'invalido') {
            $el.addClass('is-invalid');
            $feedback
                .text(mensaje || MENSAJE_ERROR_NOMBRE)
                .addClass('text-danger')
                .css('color', '#dc3545')
                .show();
        } else {
            $feedback.text('').hide();
        }
    }

    function obtenerIdExcluirPorInput($input) {
        if ($input.is('#edit_nombre_servicio')) {
            const idVal = parseInt($('#edit_id_servicio').val() || '0', 10);
            return Number.isFinite(idVal) && idVal > 0 ? idVal : 0;
        }
        return 0;
    }

    function consultarDuplicadoAjax(nombre, idExcluir = 0) {
        return $.ajax({
            url: `${urlModulo}&action=verificarNombreAjax`,
            type: 'GET',
            data: {
                nombre_servicio: nombre,
                id_servicio: idExcluir
            },
            dataType: 'json'
        });
    }

    function programarVerificacionDuplicado($input, esRequerido = true) {
        const $el = $input.first();
        const clave = obtenerClaveCampo($el);
        if (!clave) return;

        if (timersDebounce.has(clave)) {
            clearTimeout(timersDebounce.get(clave));
        }

        const valor = String($el.val() ?? '').trim();
        if (!valor || valor.length < 3 || valor.length > 50 || !regexNombreCompleto.test(valor)) {
            estadoDuplicados.set(clave, { valor, duplicado: false, verificado: true });
            return;
        }

        const idExcluir = obtenerIdExcluirPorInput($el);
        const miToken = ++tokenVerificacion;

        estadoDuplicados.set(clave, { valor, duplicado: false, verificado: false });
        establecerFeedback($el, 'verificando', 'Verificando si ya existe...');

        const timerId = setTimeout(async function () {
            if (bloqueandoValidacion) return;

            const valorActual = String($el.val() ?? '').trim();
            if (valorActual !== valor) return;

            try {
                const resp = await consultarDuplicadoAjax(valorActual, idExcluir);
                if (bloqueandoValidacion || miToken !== tokenVerificacion) return;

                const valorEnMomento = String($el.val() ?? '').trim();
                if (valorEnMomento !== valorActual) return;

                const esDuplicado = Boolean(resp && resp.success && resp.duplicado);
                estadoDuplicados.set(clave, {
                    valor: valorActual,
                    duplicado: esDuplicado,
                    verificado: true
                });

                if (!valorEnMomento) {
                    if (esRequerido) establecerFeedback($el, 'invalido', 'Este campo es obligatorio.');
                    else establecerFeedback($el, 'limpio');
                    return;
                }

                if (valorEnMomento.length < 3 || valorEnMomento.length > 50 || !regexNombreCompleto.test(valorEnMomento)) {
                    establecerFeedback($el, 'invalido', MENSAJE_ERROR_NOMBRE);
                    return;
                }

                if (esDuplicado) {
                    establecerFeedback($el, 'invalido', resp.message || MENSAJE_DUPLICADO);
                } else {
                    establecerFeedback($el, 'valido', 'Nombre disponible');
                }
            } catch (err) {
                if (miToken === tokenVerificacion && String($el.val() ?? '').trim() === valor) {
                    estadoDuplicados.set(clave, { valor, duplicado: false, verificado: true });
                    establecerFeedback($el, 'valido', 'Nombre válido');
                }
            }
        }, 350);

        timersDebounce.set(clave, timerId);
    }

    function bloqEntradaNoPermitida($input) {
        $input.on("keypress", function (e) {
            if (bloqueandoValidacion || e.ctrlKey || e.altKey || e.metaKey || e.which < 32) return;
            const char = String.fromCharCode(e.which);
            if (!regexCaracteresPermitidos.test(char)) {
                e.preventDefault();
            }
        });

        $input.on("paste", function (e) {
            if (bloqueandoValidacion) return;
            const pasted = (e.originalEvent || e).clipboardData?.getData("text") || "";
            const valActual = String($(this).val() ?? "");
            const nuevoVal = valActual.slice(0, this.selectionStart ?? valActual.length)
                + pasted
                + valActual.slice(this.selectionEnd ?? valActual.length);

            if (!regexCaracteresPermitidos.test(nuevoVal) || nuevoVal.length > 50) {
                e.preventDefault();
            }
        });
    }

    function validarCampoEntrada($input, esRequerido = true, verificarServidor = true) {
        if (!$input || !$input.length) return false;
        const $el = $input.first();
        const clave = obtenerClaveCampo($el);
        const valor = String($el.val() ?? "").trim();

        if (!valor) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
            }
            if (clave) estadoDuplicados.delete(clave);

            if (esRequerido) {
                establecerFeedback($el, 'invalido', 'Este campo es obligatorio.');
                return false;
            }
            establecerFeedback($el, 'limpio');
            return true;
        }

        if (valor.length < 3 || valor.length > 50 || !regexNombreCompleto.test(valor)) {
            if (clave && timersDebounce.has(clave)) {
                clearTimeout(timersDebounce.get(clave));
            }
            establecerFeedback($el, 'invalido', MENSAJE_ERROR_NOMBRE);
            return false;
        }

        const cached = clave ? estadoDuplicados.get(clave) : null;
        if (cached && cached.valor === valor && cached.verificado) {
            if (cached.duplicado) {
                establecerFeedback($el, 'invalido', MENSAJE_DUPLICADO);
                return false;
            }
            establecerFeedback($el, 'valido', 'Nombre disponible');
            return true;
        }

        establecerFeedback($el, 'valido', 'Nombre válido');
        if (verificarServidor) {
            programarVerificacionDuplicado($el, esRequerido);
        }
        return true;
    }

    async function validarAntesDeEnviar($input, esRequerido = true) {
        if (!validarCampoEntrada($input, esRequerido, false)) {
            return false;
        }

        const $el = $input.first();
        const clave = obtenerClaveCampo($el);
        const valor = String($el.val() ?? '').trim();
        const idExcluir = obtenerIdExcluirPorInput($el);

        if (clave && timersDebounce.has(clave)) {
            clearTimeout(timersDebounce.get(clave));
        }

        const miToken = ++tokenVerificacion;
        establecerFeedback($el, 'verificando', 'Verificando duplicados...');

        try {
            const resp = await consultarDuplicadoAjax(valor, idExcluir);
            if (miToken !== tokenVerificacion) return false;

            const esDuplicado = Boolean(resp && resp.success && resp.duplicado);
            if (clave) {
                estadoDuplicados.set(clave, { valor, duplicado: esDuplicado, verificado: true });
            }

            if (esDuplicado) {
                establecerFeedback($el, 'invalido', resp.message || MENSAJE_DUPLICADO);
                return false;
            }

            establecerFeedback($el, 'valido', 'Nombre disponible');
            return true;
        } catch (err) {
            establecerFeedback($el, 'valido', 'Nombre válido');
            return true;
        }
    }

    function configurarCampo(selector, esRequerido = true) {
        const $el = $(selector);
        bloqEntradaNoPermitida($el);
        $(document).on("input change blur", selector, function () {
            if (bloqueandoValidacion) return;
            validarCampoEntrada($(this), esRequerido, true);
        });
    }

    configurarCampo("#nombre_servicio", true);
    configurarCampo("#edit_nombre_servicio", true);

    function limpiarFormulario(formSelector, inputsJQuery = null) {
        bloqueandoValidacion = true;
        tokenVerificacion++;

        timersDebounce.forEach((timerId) => clearTimeout(timerId));
        timersDebounce.clear();

        const $target = formSelector ? $(formSelector) : inputsJQuery;
        if (!$target || !$target.length) {
            bloqueandoValidacion = false;
            return;
        }

        if (formSelector && $target[0] && typeof $target[0].reset === 'function') {
            $target[0].reset();
        }

        $target.find('.is-valid, .is-invalid').addBack('.is-valid, .is-invalid').removeClass('is-valid is-invalid');
        $target.find('input, select, textarea').addBack('input, select, textarea').each(function () {
            const $campo = $(this);
            const clave = obtenerClaveCampo($campo);
            if (clave) {
                estadoDuplicados.delete(clave);
                $(`.feedback-validacion[data-campo="${clave}"]`).remove();
            }
            $campo.siblings('.feedback-validacion, .invalid-feedback, .valid-feedback').remove();
            $campo.nextAll('.feedback-validacion, .invalid-feedback, .valid-feedback').remove();
        });
        bloqueandoValidacion = false;
    }

    function prepararModal(idModal, $input, selectorForm) {
        const $el = $(`#${idModal}`);
        if (!$el.length) return null;
        const bsModal = bootstrap.Modal.getOrCreateInstance($el[0]);

        $el.on('shown.bs.modal', () => $input.focus());
        $el.on('hide.bs.modal', () => {
            $(document.activeElement).blur();
            limpiarFormulario(null, $input);
        });

        $el.find('[data-bs-dismiss="modal"]:not(.btn-close)').on('click', () => limpiarFormulario(selectorForm));
        return bsModal;
    }

    const bsModalRegistrar = prepararModal('modalRegistrarServicio', $txtNombre, "#formRegistrarServicio");
    const bsModalEditar = prepararModal('modalEditarServicio', $editNombre, "#formEditarServicio");

    async function registrarServicioAjax(formData, formElement, bsModal, $inputCampo) {
        bloqueandoValidacion = true;
        try {
            const data = await $.ajax({
                url: `${urlModulo}&action=guardar`,
                type: 'POST',
                data: formData,
                dataType: 'json',
                processData: false,
                contentType: false
            });

            $(document.activeElement).blur();

            if (data.success) {
                await successAlert('¡Registrado!', data.message);
                limpiarFormulario(formElement);
                bsModal?.hide();
                window.recargarTablaServicios();
            } else {
                if ($inputCampo && $inputCampo.length) {
                    establecerFeedback($inputCampo, 'invalido', data.message || MENSAJE_ERROR_NOMBRE);
                }
                await errorAlert('Error', data.message);
                bsModal?.show();
            }
        } catch (err) {
            await errorAlert('Error', 'Error de comunicación con el servidor.');
        } finally {
            bloqueandoValidacion = false;
        }
    }

    $("#formRegistrarServicio").on("submit", async function (e) {
        e.preventDefault();
        const esValido = await validarAntesDeEnviar($txtNombre, true);
        if (!esValido) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }
        await registrarServicioAjax(new FormData(this), this, bsModalRegistrar, $txtNombre);
    });

    async function editarServicioAjax(formData, formElement, bsModal, $inputCampo) {
        bloqueandoValidacion = true;
        try {
            const data = await $.ajax({
                url: `${urlModulo}&action=editar`,
                type: 'POST',
                data: formData,
                dataType: 'json',
                processData: false,
                contentType: false
            });

            $(document.activeElement).blur();

            if (data.success) {
                await successAlert('¡Actualizado!', data.message);
                limpiarFormulario(formElement);
                bsModal?.hide();
                window.recargarTablaServicios();
            } else {
                if ($inputCampo && $inputCampo.length) {
                    establecerFeedback($inputCampo, 'invalido', data.message || MENSAJE_ERROR_NOMBRE);
                }
                await errorAlert('Error', data.message);
                bsModal?.show();
            }
        } catch (err) {
            await errorAlert('Error', 'Error de comunicación con el servidor.');
        } finally {
            bloqueandoValidacion = false;
        }
    }

    $("#formEditarServicio").on("submit", async function (e) {
        e.preventDefault();
        const esValido = await validarAntesDeEnviar($editNombre, true);
        if (!esValido) {
            await errorAlert('Campos Inválidos', 'Por favor revise los campos marcados en rojo.');
            return;
        }
        await editarServicioAjax(new FormData(this), this, bsModalEditar, $editNombre);
    });

    window.abrirModalEditarServicio = function (data) {
        $('#edit_id_servicio').val(data.id_servicio);
        $('#edit_nombre_servicio').val(data.nombre_servicio);
        limpiarFormulario(null, $('#edit_nombre_servicio'));

        const esInactivo = data.status_servicio === 'inactivo';
        $('#edit_status_servicio').val(esInactivo ? 'inactivo' : 'activo');
        $('#contenedor_edit_estado').toggle(esInactivo);

        bsModalEditar?.show();
    };

    function inicializarDataTableServicios() {
        if ($.fn.DataTable.isDataTable('#tablaServicios')) {
            datatableInstancia.destroy();
        }

        const modo = verEliminados ? 'eliminados' : 'activos';

        datatableInstancia = $('#tablaServicios').DataTable({
            ajax: {
                url: `${urlModulo}&action=listarServiciosAjax`,
                type: 'GET',
                dataType: 'json',
                dataSrc: function (json) {
                    if (json && json.error) return [];
                    const lista = Array.isArray(json) ? json : [];
                    return lista.filter(s => modo === 'eliminados' ? s.status_servicio !== 'activo' : s.status_servicio === 'activo');
                },
                error: function () {
                    console.error('Error al cargar servicios por AJAX');
                }
            },
            columns: [
                {
                    data: 'nombre_servicio',
                    type: 'string',
                    className: 'px-4',
                    render: function (data) {
                        return `<div class="fw-bold text-dark">${data || ''}</div>`;
                    }
                },
                {
                    data: 'status_servicio',
                    type: 'string',
                    className: 'px-4',
                    render: function (data) {
                        const esActivo = data === 'activo';
                        return `<span class="badge bg-${esActivo ? 'success' : 'danger'} text-white" style="padding: 5px 10px; border-radius: 4px; font-weight: 500;">${esActivo ? 'Activo' : 'Inactivo'}</span>`;
                    }
                },
                {
                    data: null,
                    className: 'px-4 text-center',
                    orderable: false,
                    searchable: false,
                    render: function (data) {
                        const servicioJson = JSON.stringify(data).replace(/'/g, "&apos;");
                        let btnAcciones = `<button class="btn btn-sm btn-outline-primary btn-editar me-1" style="border-radius:6px;" data-servicio='${servicioJson}'><i class="bi bi-pencil-square"></i></button>`;

                        if (data.status_servicio === 'activo') {
                            btnAcciones += `<button class="btn btn-sm btn-outline-danger btn-eliminar" style="border-radius:6px;" data-id="${data.id_servicio}" data-nombre="${data.nombre_servicio}"><i class="bi bi-trash3"></i></button>`;
                        }
                        return btnAcciones;
                    }
                }
            ],
            processing: true,
            language: {
                ...lenguajeDataTableEs,
                processing: crearMarkupSkeletonDataTable($('#tablaServicios thead th').length)
            },
            pageLength: 10,
            responsive: true,
            ordering: true,
            order: [[0, 'asc']],
            dom: '<"row mb-3"<"col-md-6"l><"col-md-6 text-end"f>>rt<"row mt-3"<"col-md-6"i><"col-md-6"p>>'
        });
    }

    window.recargarTablaServicios = function () {
        if (datatableInstancia) {
            datatableInstancia.ajax.reload(null, false);
        } else {
            inicializarDataTableServicios();
        }
    };

    $('#btnAlternarEstado').on('click', function () {
        verEliminados = !verEliminados;
        $(this).attr('data-vista', verEliminados ? 'eliminados' : 'activos')
               .toggleClass('btn-outline-secondary', !verEliminados)
               .toggleClass('btn-secondary', verEliminados);
        $('#txtBotonEstado').text(verEliminados ? 'Ver Activos' : 'Ver Inhabilitados');
        $('#iconoEstado').toggleClass('bi-eye-slash-fill', !verEliminados).toggleClass('bi-eye-fill', verEliminados);
        $('#tituloVista').text(verEliminados ? 'Servicios (Inhabilitados)' : 'Servicios');

        inicializarDataTableServicios();
    });

    $(document).on('click', '.btn-editar', function () {
        const data = $(this).data('servicio');
        if (data) window.abrirModalEditarServicio(data);
    });

    $(document).on('click', '.btn-eliminar', function () {
        const id = $(this).data('id');
        $(document.activeElement).blur();

        confirmDeleteAlert(async () => {
            try {
                const data = await $.ajax({
                    url: `${urlModulo}&action=eliminar&id=${id}`,
                    type: 'GET',
                    dataType: 'json'
                });

                if (data.success) {
                    await successAlert('Inhabilitado', data.message);
                    window.recargarTablaServicios();
                } else {
                    await errorAlert('Error de base de datos', data.message);
                }
            } catch (err) {
                await errorAlert('Error de comunicación', 'No se pudo completar la solicitud.');
            }
        });
    });

    // Carga inicial de la tabla por AJAX
    inicializarDataTableServicios();
});

