angular.module('portal', ['ngRoute']).controller('HomeCtrl', function ($scope) { $scope.x = 1; });
angular.module('portal').directive('oldWidget', function () { return { template: '<div></div>' }; });
