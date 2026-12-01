<?php

namespace Idealo\Models;

require_once __DIR__ . '/../../config/database.php';

use Idealo\Config\Database;
use PDO;
use PDOException;

class ProductoModel extends Database
{
    private $id_producto;
    private $nombre_producto;
    private $tipo_de_producto;
    private $status_producto;

    // Campos de 'caracteristica'
    private $materiales = [];
    private $colores = [];
    private $tipo_de_prenda;

    // Tallas múltiples para 'producto_caracteristica'
    private $tallas = [];

    private $conex;

    public $expNombre = '/^[a-zA-Z0-9ñÑáéíóúÁÉÍÓÚ\s\.\,\#\-]{3,150}$/u';

    public function __construct()
    {
        $this->conex = parent::connect();
    }

    /**
     * Normaliza listas recibidas como arreglo o cadena separada por coma/salto de línea
     */
    private function normalizarLista($valor): array
    {
        if (is_string($valor)) {
            $valor = preg_split('/[,;\r\n]+/', $valor);
        }
        if (!is_array($valor)) {
            return [];
        }

        $limpios = [];
        $vistos = [];

        foreach ($valor as $item) {
            $texto = trim((string) $item);
            if ($texto === '') {
                continue;
            }
            $clave = mb_strtolower($texto, 'UTF-8');
            if (!isset($vistos[$clave])) {
                $vistos[$clave] = true;
                $limpios[] = $texto;
            }
        }

        return $limpios;
    }

    /**
     * Retorna todos los productos agrupando sus materiales, colores y tallas activas
     */
    public function listarTodos(): array
    {
        try {
            $sql = "SELECT 
                        p.id_producto, 
                        p.nombre_producto, 
                        p.tipo_de_producto, 
                        p.status_producto,
                        MAX(c.tipo_de_prenda) AS tipo_de_prenda,
                        GROUP_CONCAT(DISTINCT c.detalle_material ORDER BY c.id_caracteristica SEPARATOR ', ') AS materiales_str,
                        GROUP_CONCAT(DISTINCT c.color ORDER BY c.id_caracteristica SEPARATOR ', ') AS colores_str,
                        GROUP_CONCAT(DISTINCT pc.talla ORDER BY pc.id_producto_caracteristica SEPARATOR ', ') AS tallas_str
                    FROM producto p
                    LEFT JOIN producto_caracteristica pc 
                        ON p.id_producto = pc.id_producto 
                        AND (p.status_producto = 'inactivo' OR pc.status_producto_caracteristica = 'activo')
                    LEFT JOIN caracteristica c 
                        ON pc.id_caracteristica = c.id_caracteristica
                    GROUP BY 
                        p.id_producto, 
                        p.nombre_producto, 
                        p.tipo_de_producto, 
                        p.status_producto
                    ORDER BY p.id_producto DESC";

            $stmt = $this->conex->prepare($sql);
            $stmt->execute();
            $lista = $stmt->fetchAll(PDO::FETCH_ASSOC);

            foreach ($lista as &$item) {
                $item['detalle_material'] = $item['materiales_str'] ?? '';
                $item['color'] = $item['colores_str'] ?? '';
                $item['materiales_array'] = !empty($item['materiales_str'])
                    ? array_map('trim', explode(',', $item['materiales_str']))
                    : [];
                $item['colores_array'] = !empty($item['colores_str'])
                    ? array_map('trim', explode(',', $item['colores_str']))
                    : [];
                $item['tallas_array'] = !empty($item['tallas_str'])
                    ? array_map('trim', explode(',', $item['tallas_str']))
                    : [];
            }

            return $lista;
        } catch (PDOException $error) {
            error_log('Error al listar los productos: ' . $error->getMessage());
            return [];
        }
    }

    /**
     * Retorna únicamente los productos activos con sus materiales, colores y tallas
     */
    public function listarActivos(): array
    {
        try {
            $sql = "SELECT 
                        p.id_producto, 
                        p.nombre_producto, 
                        p.tipo_de_producto, 
                        p.status_producto,
                        MAX(c.tipo_de_prenda) AS tipo_de_prenda,
                        GROUP_CONCAT(DISTINCT c.detalle_material ORDER BY c.id_caracteristica SEPARATOR ', ') AS materiales_str,
                        GROUP_CONCAT(DISTINCT c.color ORDER BY c.id_caracteristica SEPARATOR ', ') AS colores_str,
                        GROUP_CONCAT(DISTINCT pc.talla ORDER BY pc.id_producto_caracteristica SEPARATOR ', ') AS tallas_str
                    FROM producto p
                    LEFT JOIN producto_caracteristica pc 
                        ON p.id_producto = pc.id_producto 
                        AND pc.status_producto_caracteristica = 'activo'
                    LEFT JOIN caracteristica c 
                        ON pc.id_caracteristica = c.id_caracteristica
                    WHERE p.status_producto = 'activo'
                    GROUP BY 
                        p.id_producto, 
                        p.nombre_producto, 
                        p.tipo_de_producto, 
                        p.status_producto
                    ORDER BY p.id_producto DESC";

            $stmt = $this->conex->prepare($sql);
            $stmt->execute();
            $lista = $stmt->fetchAll(PDO::FETCH_ASSOC);

            foreach ($lista as &$item) {
                $item['detalle_material'] = $item['materiales_str'] ?? '';
                $item['color'] = $item['colores_str'] ?? '';
                $item['materiales_array'] = !empty($item['materiales_str'])
                    ? array_map('trim', explode(',', $item['materiales_str']))
                    : [];
                $item['colores_array'] = !empty($item['colores_str'])
                    ? array_map('trim', explode(',', $item['colores_str']))
                    : [];
                $item['tallas_array'] = !empty($item['tallas_str'])
                    ? array_map('trim', explode(',', $item['tallas_str']))
                    : [];
            }

            return $lista;
        } catch (PDOException $error) {
            error_log('Error al listar los productos activos: ' . $error->getMessage());
            return [];
        }
    }

    /**
     * Verifica si ya existe un producto con el mismo nombre
     */
    public function existeNombreProducto(string $nombre, ?int $idExcluir = null): bool
    {
        $nombreLimpio = trim($nombre);
        if ($nombreLimpio === '') {
            return false;
        }
        return $this->verificarDuplicado($nombreLimpio, $idExcluir);
    }

    /**
     * Valida y guarda (crea o actualiza) un producto con múltiples materiales, colores y tallas
     */
    public function guardar(array $datos = []): array
    {
        try {
            if (empty($datos)) {
                return ["error" => 'No se recibieron datos para procesar.'];
            }

            $id     = !empty($datos['id_producto']) ? intval($datos['id_producto']) : null;
            $nombre = trim($datos['nombre_producto'] ?? '');
            $tipo   = trim($datos['tipo_de_producto'] ?? '');
            $status = trim($datos['status_producto'] ?? 'activo');
            $prenda = trim($datos['tipo_de_prenda'] ?? $tipo);

            $entradaMateriales = $datos['materiales'] ?? ($datos['detalle_material'] ?? []);
            $entradaColores    = $datos['colores'] ?? ($datos['color'] ?? []);

            $materiales = $this->normalizarLista($entradaMateriales);
            $colores    = $this->normalizarLista($entradaColores);
            $tallas     = $this->normalizarLista($datos['tallas'] ?? []);

            if (!in_array($status, ['activo', 'inactivo'], true)) {
                $status = 'activo';
            }

            if (!preg_match($this->expNombre, $nombre)) {
                return ["error" => 'El nombre del producto debe tener entre 3 y 150 caracteres.'];
            }
            if (empty($tipo)) {
                return ["error" => 'Debe seleccionar un tipo de producto válido.'];
            }
            if (empty($materiales)) {
                return ["error" => 'Debe registrar al menos un detalle de material para el producto.'];
            }
            if (empty($colores)) {
                return ["error" => 'Debe registrar al menos un color para el producto.'];
            }
            if (empty($tallas)) {
                return ["error" => 'Debe seleccionar al menos una talla o medida.'];
            }
            if ($this->verificarDuplicado($nombre, $id)) {
                return ["error" => 'Ya existe un producto registrado con ese nombre.'];
            }

            $this->id_producto      = $id;
            $this->nombre_producto  = $nombre;
            $this->tipo_de_producto = $tipo;
            $this->status_producto  = $status;
            $this->tipo_de_prenda   = $prenda !== '' ? $prenda : $tipo;
            $this->materiales       = $materiales;
            $this->colores          = $colores;
            $this->tallas           = $tallas;

            if (empty($this->id_producto)) {
                return $this->registrarTransaccional();
            }

            return $this->actualizarTransaccional();
        } catch (PDOException $error) {
            error_log('Error al procesar el producto: ' . $error->getMessage());
            return ["error" => 'No se pudo procesar el producto. Intente nuevamente.'];
        }
    }

    private function verificarDuplicado($nombre, $id = null): bool
    {
        if ($id !== null) {
            $sql = "SELECT COUNT(*) FROM producto WHERE LOWER(nombre_producto) = LOWER(?) AND id_producto != ?";
            $query = $this->conex->prepare($sql);
            $query->execute([$nombre, $id]);
        } else {
            $sql = "SELECT COUNT(*) FROM producto WHERE LOWER(nombre_producto) = LOWER(?)";
            $query = $this->conex->prepare($sql);
            $query->execute([$nombre]);
        }
        return (int) $query->fetchColumn() > 0;
    }

    /**
     * Busca o crea una fila en 'caracteristica' para la combinación material + color + prenda
     */
    private function obtenerOCrearCaracteristica(string $material, string $color): int
    {
        $sqlBuscar = "SELECT id_caracteristica 
                      FROM `caracteristica` 
                      WHERE LOWER(TRIM(COALESCE(detalle_material, ''))) = LOWER(TRIM(?))
                        AND LOWER(TRIM(COALESCE(color, ''))) = LOWER(TRIM(?))
                        AND LOWER(TRIM(COALESCE(tipo_de_prenda, ''))) = LOWER(TRIM(?))
                      LIMIT 1";
        $stmtBuscar = $this->conex->prepare($sqlBuscar);
        $stmtBuscar->execute([$material, $color, $this->tipo_de_prenda]);
        $idExistente = $stmtBuscar->fetchColumn();

        if ($idExistente) {
            $sqlAct = "UPDATE `caracteristica` SET `status_caracteristica` = 'activo' WHERE `id_caracteristica` = ?";
            $this->conex->prepare($sqlAct)->execute([$idExistente]);
            return (int) $idExistente;
        }

        $sqlIns = "INSERT INTO `caracteristica` (`detalle_material`, `color`, `tipo_de_prenda`, `status_caracteristica`) 
                   VALUES (?, ?, ?, 'activo')";
        $stmtIns = $this->conex->prepare($sqlIns);
        $stmtIns->execute([$material, $color, $this->tipo_de_prenda]);

        return (int) $this->conex->lastInsertId();
    }

    /**
     * REGISTRO TRANSACCIONAL (múltiples materiales x múltiples colores x múltiples tallas)
     */
    private function registrarTransaccional(): array
    {
        try {
            $this->conex->beginTransaction();

            $sqlP = "INSERT INTO `producto` (`nombre_producto`, `tipo_de_producto`, `status_producto`) 
                     VALUES (:nombre, :tipo, :status)";
            $stmtP = $this->conex->prepare($sqlP);
            $stmtP->execute([
                ':nombre' => $this->nombre_producto,
                ':tipo'   => $this->tipo_de_producto,
                ':status' => $this->status_producto
            ]);
            $idProducto = (int) $this->conex->lastInsertId();

            $sqlPC = "INSERT INTO `producto_caracteristica` 
                      (`id_producto`, `id_caracteristica`, `talla`, `status_producto_caracteristica`) 
                      VALUES (?, ?, ?, ?)";
            $stmtPC = $this->conex->prepare($sqlPC);

            foreach ($this->materiales as $material) {
                foreach ($this->colores as $color) {
                    $idCaracteristica = $this->obtenerOCrearCaracteristica($material, $color);
                    foreach ($this->tallas as $talla) {
                        $stmtPC->execute([$idProducto, $idCaracteristica, $talla, $this->status_producto]);
                    }
                }
            }

            $this->conex->commit();
            return ["success" => true];
        } catch (PDOException $error) {
            if ($this->conex->inTransaction()) {
                $this->conex->rollBack();
            }
            error_log('Error en el registro transaccional del producto: ' . $error->getMessage());
            return ["error" => 'No se pudo registrar el producto. Intente nuevamente.'];
        }
    }

    /**
     * ACTUALIZACIÓN TRANSACCIONAL (sincroniza material + color + talla)
     */
    private function actualizarTransaccional(): array
    {
        try {
            $this->conex->beginTransaction();

            $sqlP = "UPDATE `producto` 
                     SET `nombre_producto` = ?, `tipo_de_producto` = ?, `status_producto` = ? 
                     WHERE `id_producto` = ?";
            $this->conex->prepare($sqlP)->execute([
                $this->nombre_producto,
                $this->tipo_de_producto,
                $this->status_producto,
                $this->id_producto
            ]);

            $sqlCur = "SELECT pc.id_producto_caracteristica, pc.id_caracteristica, pc.talla, c.detalle_material, c.color
                         FROM `producto_caracteristica` pc
                         INNER JOIN `caracteristica` c ON pc.id_caracteristica = c.id_caracteristica
                         WHERE pc.id_producto = ?";
            $stmtCur = $this->conex->prepare($sqlCur);
            $stmtCur->execute([$this->id_producto]);
            $existentes = $stmtCur->fetchAll(PDO::FETCH_ASSOC);

            $mapExistentes = [];
            foreach ($existentes as $ex) {
                $clave = mb_strtolower(trim((string) $ex['detalle_material']), 'UTF-8') . '|' .
                         mb_strtolower(trim((string) $ex['color']), 'UTF-8') . '|' .
                         mb_strtolower(trim((string) $ex['talla']), 'UTF-8');
                $mapExistentes[$clave] = $ex['id_producto_caracteristica'];
            }

            $clavesDeseadas = [];
            $stmtInsPC = $this->conex->prepare(
                "INSERT INTO `producto_caracteristica` (`id_producto`, `id_caracteristica`, `talla`, `status_producto_caracteristica`) VALUES (?, ?, ?, ?)"
            );
            $stmtUpdPC = $this->conex->prepare(
                "UPDATE `producto_caracteristica` SET `id_caracteristica` = ?, `status_producto_caracteristica` = ? WHERE `id_producto_caracteristica` = ?"
            );

            foreach ($this->materiales as $material) {
                foreach ($this->colores as $color) {
                    $idCaracteristica = $this->obtenerOCrearCaracteristica($material, $color);
                    foreach ($this->tallas as $talla) {
                        $clave = mb_strtolower($material, 'UTF-8') . '|' .
                                 mb_strtolower($color, 'UTF-8') . '|' .
                                 mb_strtolower($talla, 'UTF-8');
                        $clavesDeseadas[$clave] = true;

                        if (isset($mapExistentes[$clave])) {
                            $stmtUpdPC->execute([$idCaracteristica, $this->status_producto, $mapExistentes[$clave]]);
                        } else {
                            $stmtInsPC->execute([$this->id_producto, $idCaracteristica, $talla, $this->status_producto]);
                        }
                    }
                }
            }

            $stmtCheckDetalle = $this->conex->prepare("SELECT COUNT(*) FROM `detalle_pedido` WHERE `id_producto_caracteristica` = ?");
            $stmtInactivar = $this->conex->prepare("UPDATE `producto_caracteristica` SET `status_producto_caracteristica` = 'inactivo' WHERE `id_producto_caracteristica` = ?");
            $stmtDelete = $this->conex->prepare("DELETE FROM `producto_caracteristica` WHERE `id_producto_caracteristica` = ?");

            foreach ($existentes as $ex) {
                $clave = mb_strtolower(trim((string) $ex['detalle_material']), 'UTF-8') . '|' .
                         mb_strtolower(trim((string) $ex['color']), 'UTF-8') . '|' .
                         mb_strtolower(trim((string) $ex['talla']), 'UTF-8');
                if (!isset($clavesDeseadas[$clave])) {
                    $stmtCheckDetalle->execute([$ex['id_producto_caracteristica']]);
                    if ((int) $stmtCheckDetalle->fetchColumn() > 0) {
                        $stmtInactivar->execute([$ex['id_producto_caracteristica']]);
                    } else {
                        $stmtDelete->execute([$ex['id_producto_caracteristica']]);
                    }
                }
            }

            $this->conex->commit();
            return ["success" => true];
        } catch (PDOException $error) {
            if ($this->conex->inTransaction()) {
                $this->conex->rollBack();
            }
            error_log('Error al actualizar el producto: ' . $error->getMessage());
            return ["error" => 'No se pudo actualizar el producto. Intente nuevamente.'];
        }
    }

    /**
     * Activa o inactiva el producto y sus variantes en 'producto_caracteristica'
     */
    public function getCambiarEstado($id, $nuevoEstado): array
    {
        try {
            $this->conex->beginTransaction();

            $this->conex->prepare("UPDATE `producto` SET `status_producto` = ? WHERE `id_producto` = ?")
                ->execute([$nuevoEstado, $id]);

            $this->conex->prepare("UPDATE `producto_caracteristica` SET `status_producto_caracteristica` = ? WHERE `id_producto` = ?")
                ->execute([$nuevoEstado, $id]);

            $this->conex->commit();
            return ["success" => true];
        } catch (PDOException $error) {
            if ($this->conex->inTransaction()) {
                $this->conex->rollBack();
            }
            error_log('Error al cambiar el estado del producto: ' . $error->getMessage());
            return ["error" => 'No se pudo cambiar el estado del producto. Intente nuevamente.'];
        }
    }
}